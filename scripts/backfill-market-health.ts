/**
 * Rebuild historical daily market breadth and MMI input metrics
 * consistently from ScreenerPrice + IndexHistory (NIFTY50), saving to AppConfig.
 *
 * Unlike earlier versions, this script does NOT mix filtered MomentumScore rows
 * into raw ScreenerPrice history (which caused sudden coverage jumps like
 * 1,262 -> 2,245 stocks on 2026-09-04).
 *
 * Usage:
 *   npx tsx scripts/backfill-market-health.ts [--seed-json path/to/seed.json] [--dry-run]
 */

import * as fs from 'fs';
import { createClient } from '@libsql/client';

for (const envFile of ['.env.local', '/Users/arunrajnayak/Work/Hobby/Alpha/.env.local']) {
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf-8').split('\n')) {
      const match = line.match(/^([^=]+)=(.*)$/);
      if (match && !process.env[match[1].trim()]) {
        process.env[match[1].trim()] = match[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const seedIdx = args.indexOf('--seed-json');
const seedJsonPath = seedIdx >= 0 ? args[seedIdx + 1] : null;

const TURSO_URL = process.env.DATABASE_URL ?? process.env.TURSO_DATABASE_URL;
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN;

if (!TURSO_URL || !TURSO_URL.startsWith('libsql')) {
  console.error('DATABASE_URL (or TURSO_DATABASE_URL) must point to a libsql:// Turso database');
  process.exit(1);
}

const client = createClient({
  url: TURSO_URL,
  authToken: TURSO_TOKEN,
});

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
}

function istYmdFromRaw(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

function isWeekendIST(ymd: string): boolean {
  const dow = new Date(`${ymd}T00:00:00.000Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

function computeRollingNiftyVol(rows: Array<{ date: string; close: number }>): Map<string, number> {
  // Collapse multiple rows for the same IST date (keep latest close) and skip weekends
  const byDate = new Map<string, number>();
  for (const r of rows) {
    if (!(r.close > 0)) continue;
    const ymd = istYmdFromRaw(r.date);
    if (isWeekendIST(ymd)) continue;
    byDate.set(ymd, r.close);
  }
  const dates = Array.from(byDate.keys()).sort();
  const out = new Map<string, number>();
  const rets: number[] = [];
  let prevClose = 0;
  let lastVol: number | undefined;
  for (const d of dates) {
    const close = byDate.get(d)!;
    if (close !== prevClose) {
      if (prevClose > 0) {
        rets.push((close - prevClose) / prevClose);
        if (rets.length >= 20) {
          const win = rets.slice(-20);
          const mean = win.reduce((a, b) => a + b, 0) / 20;
          const variance = win.reduce((a, b) => a + (b - mean) ** 2, 0) / 19;
          lastVol = Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
        }
      }
      prevClose = close;
    }
    if (lastVol !== undefined) out.set(d, lastVol);
  }
  return out;
}

async function main() {
  console.log('Connecting to Turso:', TURSO_URL);

  // 1. Fetch NIFTY50 closes for 20d realized volatility (full timestamp for IST conversion)
  console.log('[1/4] Fetching NIFTY50 IndexHistory...');
  const idxRes = await client.execute(`
    SELECT date, close
    FROM IndexHistory
    WHERE symbol = 'NIFTY50'
    ORDER BY date ASC
  `);
  const niftyVolMap = computeRollingNiftyVol(
    idxRes.rows.map(r => ({ date: String(r.date), close: Number(r.close) })),
  );
  console.log(`  Computed 20d realized vol for ${niftyVolMap.size} NIFTY50 trading days`);

  // 2. Fetch ScreenerPrice history in bounded symbol chunks (avoids Turso mem_hrana_response limit)
  console.log('[2/4] Fetching ScreenerPrice history (chunked by symbol)...');
  const t0 = Date.now();
  const symRes = await client.execute(`SELECT DISTINCT symbol FROM ScreenerPrice ORDER BY symbol ASC`);
  const allSymbols = symRes.rows.map(r => String(r.symbol));
  console.log(`  Found ${allSymbols.length} symbols; fetching in batches of 200...`);

  const symbolPrices = new Map<string, Array<{ date: string; high: number; low: number; close: number }>>();
  const dateCounts = new Map<string, number>();
  let totalRows = 0;

  const CHUNK = 200;
  for (let i = 0; i < allSymbols.length; i += CHUNK) {
    const batch = allSymbols.slice(i, i + CHUNK);
    const placeholders = batch.map(() => '?').join(',');
    const spRes = await client.execute({
      sql: `
        SELECT symbol, date, high, low, close
        FROM ScreenerPrice
        WHERE symbol IN (${placeholders})
        ORDER BY symbol ASC, date ASC
      `,
      args: batch,
    });
    totalRows += spRes.rows.length;

    for (const r of spRes.rows) {
      const s = String(r.symbol);
      const d = String(r.date);
      let arr = symbolPrices.get(s);
      if (!arr) {
        arr = [];
        symbolPrices.set(s, arr);
      }
      arr.push({
        date: d,
        high: Number(r.high),
        low: Number(r.low),
        close: Number(r.close),
      });
      dateCounts.set(d, (dateCounts.get(d) || 0) + 1);
    }
    if ((i / CHUNK) % 4 === 0 || i + CHUNK >= allSymbols.length) {
      console.log(`    ${Math.min(i + CHUNK, allSymbols.length)}/${allSymbols.length} symbols (${totalRows.toLocaleString()} rows)`);
    }
  }
  console.log(`  Loaded ${totalRows.toLocaleString()} rows in ${((Date.now() - t0) / 1000).toFixed(2)}s`);

  const genuineTradingDates = Array.from(dateCounts.entries())
    .filter(([, count]) => count >= 1000)
    .map(([date]) => date)
    .sort();
  console.log(`  Genuine trading days (>=1000 stocks): ${genuineTradingDates.length} (${genuineTradingDates[0]} -> ${genuineTradingDates.at(-1)})`);

  const genuineDateSet = new Set(genuineTradingDates);
  // Require 252 trading days so 52W High/Low is fully populated (no mix of 200d vs 252d)
  const tradingDaysFrom252 = genuineTradingDates.slice(251);
  console.log(`  Days with >=252 trading-day history: ${tradingDaysFrom252.length} (${tradingDaysFrom252[0]} -> ${tradingDaysFrom252.at(-1)})`);

  // 3. Sliding DMAs, ATH proximity, and 52W High/Low
  console.log('[3/4] Computing consistent DMA, ATH, and 52W NH-NL series...');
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
      totalStocks: 0,
      above200: 0,
      above100: 0,
      above50: 0,
      above20: 0,
      nearAth10: 0,
      nearAth20: 0,
      nearAth30: 0,
      near52wHigh: 0,
      near52wLow: 0,
    });
  }

  for (const [, prices] of symbolPrices) {
    const valid = prices.filter(p => genuineDateSet.has(p.date) && p.close > 0);
    if (valid.length < 252) continue;

    let sum20 = 0, sum50 = 0, sum100 = 0, sum200 = 0;
    let runningAth = 0;

    // Monotonic deques for O(N) rolling 252-day max high and min low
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

  const tursoHistory: HealthDayRecord[] = [];
  for (const date of tradingDaysFrom252) {
    const agg = dailyAgg.get(date)!;
    if (agg.totalStocks < 500) continue;
    const total = agg.totalStocks;
    const pNh = Number(((agg.near52wHigh / total) * 100).toFixed(1));
    const pNl = Number(((agg.near52wLow / total) * 100).toFixed(1));
    const vol = niftyVolMap.get(date);
    tursoHistory.push({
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
    });
  }

  // Optional seed history strictly earlier than Turso's 252d start date
  let finalHistory: HealthDayRecord[] = [];
  if (seedJsonPath) {
    if (!fs.existsSync(seedJsonPath)) {
      console.error(`Seed JSON not found: ${seedJsonPath}`);
      process.exit(1);
    }
    const seedRows: HealthDayRecord[] = JSON.parse(fs.readFileSync(seedJsonPath, 'utf-8'));
    const cutoff = tursoHistory[0]?.date ?? '9999-12-31';
    const earlier = seedRows.filter(r => r.date < cutoff);
    console.log(`  Prepended ${earlier.length} seed days (< ${cutoff}) from ${seedJsonPath}`);
    finalHistory = [...earlier, ...tursoHistory];
  } else {
    finalHistory = tursoHistory;
  }

  console.log(`  Final series: ${finalHistory.length} days (${finalHistory[0]?.date} -> ${finalHistory.at(-1)?.date})`);
  console.log('  Latest sample:', finalHistory.at(-1));

  if (dryRun) {
    console.log('Dry run enabled — skipping Turso write.');
    return;
  }

  console.log('[4/4] Upserting market_health_history_daily into AppConfig...');
  await client.execute({
    sql: `
      INSERT INTO AppConfig (key, value, updatedAt)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
    `,
    args: ['market_health_history_daily', JSON.stringify(finalHistory), new Date().toISOString()],
  });
  console.log(`Done! Stored ${finalHistory.length} clean daily rows in Turso.`);
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
