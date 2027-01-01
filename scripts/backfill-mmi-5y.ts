/**
 * Backfill ~5 years of daily MMI / market health history from Upstox V3 candles.
 *
 * Fetches daily OHLC candles for eligible NSE equity symbols from 2020-01-01 up to
 * the cutoff date (default: 2025-10-10, where Turso ScreenerPrice reaches 252d depth)
 * WITHOUT bloating the ScreenerPrice table in Turso. Computes the exact same rolling
 * DMAs, ATH proximity, 52W NH-NL, and NIFTY50 EWMA-94 volatility series as
 * scripts/backfill-market-health.ts, then merges the earlier rows into
 * AppConfig['market_health_history_daily'].
 *
 * Usage:
 *   node --env-file=.env.local --conditions=react-server --import tsx scripts/backfill-mmi-5y.ts [--from 2020-01-01] [--cutoff 2025-10-10] [--concurrency 15] [--dry-run]
 */

import * as fs from 'fs';
import { createClient } from '@libsql/client';
import { ensureInstrumentMaster, getAllSymbols, getAllInstrumentData, getBESymbols } from '../src/lib/instrument-service';
import { isETFWhitelisted } from '../src/lib/screener/scoring';
import { EWMA_LAMBDA, NIFTY_KEY } from '../src/lib/live-mood';
import { getHistoricalCandles } from '../src/lib/upstox/client';
import { withConcurrency } from '../src/lib/screener/utils';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');

function getArg(flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const FROM_DATE = getArg('--from', '2020-01-01');
const CUTOFF_DATE = getArg('--cutoff', '2025-10-10');
const CONCURRENCY = Math.max(1, Math.min(8, Number(getArg('--concurrency', '3'))));
const THROTTLE_MS = Math.max(100, Number(getArg('--throttle', '250')));
const SAVE_SEED = getArg('--save-seed', '');

const TURSO_URL = process.env.DATABASE_URL ?? process.env.TURSO_DATABASE_URL;
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN;

if (!TURSO_URL || !TURSO_URL.startsWith('libsql')) {
  console.error('DATABASE_URL (or TURSO_DATABASE_URL) must point to a libsql:// Turso database');
  process.exit(1);
}

const client = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN });

interface HealthDayRecord {
  date: string;
  totalStocks: number;
  pctAbove200Dma: number;
  pctAbove100Dma: number;
  pctAbove50Dma: number;
  pctAbove20Dma: number;
  pctNearAth10: number;
  pctNearAth20: number;
  pctNearAth30: number;
  pctNear52wHigh?: number;
  pctNear52wLow?: number;
  netNhNl52w?: number;
  niftyVol20d?: number;
  niftyVolEwma94?: number;
}

interface DailyBar {
  date: string;
  high: number;
  low: number;
  close: number;
}

function isWeekendIST(ymd: string): boolean {
  const dow = new Date(`${ymd}T00:00:00.000Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

function computeRollingNiftyVol(
  bars: Array<{ date: string; close: number }>,
): { vol20Map: Map<string, number>; ewmaMap: Map<string, number> } {
  const byDate = new Map<string, number>();
  for (const r of bars) {
    if (!(r.close > 0)) continue;
    if (isWeekendIST(r.date)) continue;
    byDate.set(r.date, r.close);
  }
  const dates = Array.from(byDate.keys()).sort();
  const vol20Map = new Map<string, number>();
  const ewmaMap = new Map<string, number>();
  const rets: number[] = [];
  const seed: number[] = [];
  let prevClose = 0;
  let lastVol20: number | undefined;
  let ewmaVar: number | undefined;

  for (const d of dates) {
    const close = byDate.get(d)!;
    if (close !== prevClose) {
      if (prevClose > 0) {
        const r = (close - prevClose) / prevClose;
        rets.push(r);
        if (rets.length >= 20) {
          const win = rets.slice(-20);
          const mean = win.reduce((a, b) => a + b, 0) / 20;
          const variance = win.reduce((a, b) => a + (b - mean) ** 2, 0) / 19;
          lastVol20 = Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
        }
        if (ewmaVar === undefined) {
          seed.push(r * r);
          if (seed.length === 20) ewmaVar = seed.reduce((a, b) => a + b, 0) / 20;
        } else {
          ewmaVar = EWMA_LAMBDA * ewmaVar + (1 - EWMA_LAMBDA) * r * r;
        }
      }
      prevClose = close;
    }
    if (lastVol20 !== undefined) vol20Map.set(d, lastVol20);
    if (ewmaVar !== undefined) ewmaMap.set(d, Number((Math.sqrt(ewmaVar * 252) * 100).toFixed(2)));
  }
  return { vol20Map, ewmaMap };
}

let cooldownUntil = 0;
async function waitForCooldown() {
  const remaining = cooldownUntil - Date.now();
  if (remaining > 0) await new Promise(r => setTimeout(r, remaining));
}

async function fetchCandlesWithRetry(instrumentKey: string, fromDate: string, toDate: string): Promise<DailyBar[]> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitForCooldown();
    try {
      const { candles } = await getHistoricalCandles(instrumentKey, 'day', fromDate, toDate);
      if (!candles.length) return [];
      const bars: DailyBar[] = [];
      for (const c of candles) {
        if (!(c.close > 0)) continue;
        bars.push({
          date: c.timestamp.slice(0, 10),
          high: c.high,
          low: c.low,
          close: c.close,
        });
      }
      bars.sort((a, b) => a.date.localeCompare(b.date));
      return bars;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimit = msg.includes('429') || msg.includes('1015') || msg.toLowerCase().includes('rate') || msg.toLowerCase().includes('too many');
      if (isRateLimit) {
        const waitMs = 60_000 * (attempt + 1);
        cooldownUntil = Math.max(cooldownUntil, Date.now() + waitMs);
        console.log(`  [rate-limit] Pausing all workers for ${waitMs / 1000}s (attempt ${attempt + 1}/4)...`);
        throw err; // Let retry round re-queue this symbol
      }
      if (attempt < 3 && (msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('fetch failed'))) {
        await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      return [];
    }
  }
  return [];
}

async function main() {
  const t0 = Date.now();
  console.log(`MMI 5Y Backfill: ${FROM_DATE} -> < ${CUTOFF_DATE} (concurrency=${CONCURRENCY}, dryRun=${dryRun})`);

  // 1. Fetch NIFTY50 full history for consistent EWMA-94 & 20d vol
  console.log('[1/4] Fetching NIFTY50 daily candles from Upstox V3...');
  const todayStr = new Date().toISOString().slice(0, 10);
  let niftyBars: DailyBar[] = [];
  for (let attempt = 0; attempt < 4 && niftyBars.length === 0; attempt++) {
    try {
      niftyBars = await fetchCandlesWithRetry(NIFTY_KEY, FROM_DATE, todayStr);
    } catch {
      await waitForCooldown();
    }
  }
  if (niftyBars.length < 500) {
    throw new Error(`Expected >=500 NIFTY50 candles, got ${niftyBars.length}`);
  }
  const { vol20Map: niftyVolMap, ewmaMap: niftyEwmaMap } = computeRollingNiftyVol(niftyBars);
  console.log(`  NIFTY50: ${niftyBars.length} candles (${niftyBars[0].date} -> ${niftyBars.at(-1)!.date}), ewma94=${niftyEwmaMap.size}`);

  // 2. Build eligible symbol -> instrumentKey list matching backfill-market-health.ts exclusions
  console.log('[2/4] Loading eligible NSE equity universe...');
  await ensureInstrumentMaster();
  const instrumentMap = await getAllInstrumentData(await getAllSymbols());
  const beSymbols = await getBESymbols();
  const excludedSymbols = new Set<string>();
  for (const [symbol, data] of instrumentMap) {
    const isin = data.key.split('|')[1] || '';
    if (
      data.key.startsWith('NSE_INDEX|') ||
      (isin.startsWith('INF') && !isETFWhitelisted(symbol)) ||
      beSymbols.has(symbol) ||
      data.instrumentType === 'BZ' ||
      /-B[EZ]$/.test(symbol)
    ) {
      excludedSymbols.add(symbol);
    }
  }

  const spRes = await client.execute(`
    SELECT symbol, MAX(instrumentKey) as instrumentKey
    FROM ScreenerPrice
    GROUP BY symbol
    ORDER BY symbol ASC
  `);
  const targets = spRes.rows
    .map(r => ({ symbol: String(r.symbol), instrumentKey: String(r.instrumentKey) }))
    .filter(t => t.instrumentKey.startsWith('NSE_EQ|') && !excludedSymbols.has(t.symbol) && !/-B[EZ]$/.test(t.symbol));
  console.log(`  Eligible symbols to fetch: ${targets.length} (excluded ${spRes.rows.length - targets.length})`);

  // 3. Fetch daily OHLC from Upstox V3 (strictly through CUTOFF_DATE)
  console.log(`[3/4] Fetching daily OHLC (${FROM_DATE} -> ${CUTOFF_DATE}) from Upstox V3...`);
  const dateCounts = new Map<string, number>();
  const symbolBars = new Map<string, DailyBar[]>();
  let done = 0;
  let withData = 0;
  let totalBars = 0;

  let queue = targets;
  for (let round = 0; round < 5 && queue.length > 0; round++) {
    if (round > 0) {
      const waitSec = 35 * round;
      console.log(`  Rate-limited on ${queue.length} symbols; cooling off ${waitSec}s before retry round ${round + 1}...`);
      await new Promise(r => setTimeout(r, waitSec * 1000));
    }
    const res = await withConcurrency(
      queue,
      async ({ symbol, instrumentKey }) => {
        const bars = await fetchCandlesWithRetry(instrumentKey, FROM_DATE, CUTOFF_DATE);
        done++;
        if (bars.length >= 252) {
          symbolBars.set(symbol, bars);
          withData++;
          totalBars += bars.length;
          for (const b of bars) {
            if (b.date < CUTOFF_DATE) dateCounts.set(b.date, (dateCounts.get(b.date) || 0) + 1);
          }
        }
        if (done % 250 === 0 || done === targets.length) {
          const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
          console.log(`  ${done}/${targets.length} fetched (${withData} >=252d, ${totalBars.toLocaleString()} bars, ${elapsed}s)`);
        }
      },
      CONCURRENCY,
      250,
      THROTTLE_MS,
    );
    queue = res.rateLimited;
  }
  if (queue.length > 0) {
    console.log(`  Skipped ${queue.length} still-rate-limited symbols after retries`);
  }

  // Require >= 500 stocks on a date for it to count as a genuine trading session
  const genuineTradingDates = Array.from(dateCounts.entries())
    .filter(([, count]) => count >= 500 && count >= 0)
    .map(([date]) => date)
    .sort();
  console.log(`  Genuine trading days (< ${CUTOFF_DATE}): ${genuineTradingDates.length} (${genuineTradingDates[0]} -> ${genuineTradingDates.at(-1)})`);

  if (genuineTradingDates.length <= 252) {
    throw new Error(`Not enough genuine trading days fetched: ${genuineTradingDates.length}`);
  }

  const genuineDateSet = new Set(genuineTradingDates);
  const tradingDaysFrom252 = genuineTradingDates.slice(251);

  const dailyAgg = new Map<string, {
    totalStocks: number;
    above200: number;
    above100: number;
    above50: number;
    above20: number;
    nearAth10: number;
    nearAth20: number;
    nearAth30: number;
    near52wHigh: number;
    near52wLow: number;
  }>();

  for (const date of tradingDaysFrom252) {
    dailyAgg.set(date, {
      totalStocks: 0, above200: 0, above100: 0, above50: 0, above20: 0,
      nearAth10: 0, nearAth20: 0, nearAth30: 0, near52wHigh: 0, near52wLow: 0,
    });
  }

  for (const [, prices] of symbolBars) {
    const valid = prices.filter(p => genuineDateSet.has(p.date) && p.close > 0);
    if (valid.length < 252) continue;

    let sum20 = 0, sum50 = 0, sum100 = 0, sum200 = 0;
    let runningAth = 0;
    const maxDq: number[] = [];
    const minDq: number[] = [];

    for (let i = 0; i < valid.length; i++) {
      const p = valid[i];
      if (p.high > runningAth) runningAth = p.high;

      sum20 += p.close;
      if (i >= 20) sum20 -= valid[i - 20].close;
      sum50 += p.close;
      if (i >= 50) sum50 -= valid[i - 50].close;
      sum100 += p.close;
      if (i >= 100) sum100 -= valid[i - 100].close;
      sum200 += p.close;
      if (i >= 200) sum200 -= valid[i - 200].close;

      while (maxDq.length && valid[maxDq[maxDq.length - 1]].high <= p.high) maxDq.pop();
      maxDq.push(i);
      if (maxDq[0] <= i - 252) maxDq.shift();

      if (p.low > 0) {
        while (minDq.length && valid[minDq[minDq.length - 1]].low >= p.low) minDq.pop();
        minDq.push(i);
      }
      while (minDq.length && minDq[0] <= i - 252) minDq.shift();

      if (i < 251) continue;
      const agg = dailyAgg.get(p.date);
      if (!agg) continue;

      agg.totalStocks++;
      if (p.close >= sum200 / 200) agg.above200++;
      if (p.close >= sum100 / 100) agg.above100++;
      if (p.close >= sum50 / 50) agg.above50++;
      if (p.close >= sum20 / 20) agg.above20++;

      if (runningAth > 0) {
        const prox = p.close / runningAth;
        if (prox >= 0.90) agg.nearAth10++;
        if (prox >= 0.80) agg.nearAth20++;
        if (prox >= 0.70) agg.nearAth30++;
      }

      const hi52 = valid[maxDq[0]]?.high ?? 0;
      const lo52 = minDq.length ? valid[minDq[0]].low : 0;
      if (hi52 > 0 && p.close >= 0.90 * hi52) agg.near52wHigh++;
      if (lo52 > 0 && p.close <= 1.10 * lo52) agg.near52wLow++;
    }
  }

  const earlierRows: HealthDayRecord[] = [];
  for (const date of tradingDaysFrom252) {
    const agg = dailyAgg.get(date)!;
    if (agg.totalStocks < 500) continue;
    const total = agg.totalStocks;
    const pNh = Number(((agg.near52wHigh / total) * 100).toFixed(1));
    const pNl = Number(((agg.near52wLow / total) * 100).toFixed(1));
    const vol = niftyVolMap.get(date);
    const ewma = niftyEwmaMap.get(date);
    earlierRows.push({
      date,
      totalStocks: total,
      pctAbove200Dma: Number(((agg.above200 / total) * 100).toFixed(1)),
      pctAbove100Dma: Number(((agg.above100 / total) * 100).toFixed(1)),
      pctAbove50Dma: Number(((agg.above50 / total) * 100).toFixed(1)),
      pctAbove20Dma: Number(((agg.above20 / total) * 100).toFixed(1)),
      pctNearAth10: Number(((agg.nearAth10 / total) * 100).toFixed(1)),
      pctNearAth20: Number(((agg.nearAth20 / total) * 100).toFixed(1)),
      pctNearAth30: Number(((agg.nearAth30 / total) * 100).toFixed(1)),
      pctNear52wHigh: pNh,
      pctNear52wLow: pNl,
      netNhNl52w: Number((pNh - pNl).toFixed(2)),
      ...(vol !== undefined ? { niftyVol20d: vol } : {}),
      ...(ewma !== undefined ? { niftyVolEwma94: ewma } : {}),
    });
  }

  if (SAVE_SEED) {
    fs.writeFileSync(SAVE_SEED, JSON.stringify(earlierRows));
    console.log(`  Saved ${earlierRows.length} seed rows to ${SAVE_SEED}`);
  }

  // 4. Merge with existing Turso rows >= CUTOFF_DATE
  console.log('[4/4] Merging with existing market_health_history_daily...');
  const existingRes = await client.execute({
    sql: `SELECT value FROM AppConfig WHERE key = 'market_health_history_daily'`,
    args: [],
  });
  let existingRows: HealthDayRecord[] = [];
  if (existingRes.rows[0]?.value) {
    existingRows = JSON.parse(String(existingRes.rows[0].value));
  }
  const keptTurso = existingRows
    .filter(r => r.date >= CUTOFF_DATE)
    .map(r => {
      const vol = r.niftyVol20d ?? niftyVolMap.get(r.date);
      const ewma = r.niftyVolEwma94 ?? niftyEwmaMap.get(r.date);
      return {
        ...r,
        ...(vol !== undefined ? { niftyVol20d: vol } : {}),
        ...(ewma !== undefined ? { niftyVolEwma94: ewma } : {}),
      };
    });

  const finalHistory = [...earlierRows, ...keptTurso];
  const validV4 = finalHistory.filter(
    r => r.totalStocks >= 500 && typeof r.netNhNl52w === 'number' && Number.isFinite(r.netNhNl52w) &&
      typeof r.niftyVolEwma94 === 'number' && Number.isFinite(r.niftyVolEwma94),
  );
  console.log(`  Earlier (Upstox): ${earlierRows.length} rows (${earlierRows[0]?.date} -> ${earlierRows.at(-1)?.date})`);
  console.log(`  Kept (Turso >= ${CUTOFF_DATE}): ${keptTurso.length} rows (${keptTurso[0]?.date} -> ${keptTurso.at(-1)?.date})`);
  console.log(`  Final series: ${finalHistory.length} rows, valid v4: ${validV4.length} (scored MMI ~${Math.max(0, validV4.length - 252)} days)`);
  console.log('  Sample first row:', earlierRows[0]);
  console.log('  Sample seam before cutoff:', earlierRows.at(-1));
  console.log('  Sample seam after cutoff:', keptTurso[0]);
  console.log(`  Payload size: ${(JSON.stringify(finalHistory).length / 1024).toFixed(1)} KB`);

  if (dryRun) {
    console.log('Dry run enabled — skipping Turso write.');
    return;
  }

  await client.execute({
    sql: `
      INSERT INTO AppConfig (key, value, updatedAt)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
    `,
    args: ['market_health_history_daily', JSON.stringify(finalHistory), new Date().toISOString()],
  });
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s! Wrote ${finalHistory.length} daily rows to Turso.`);
}

main().catch(err => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
