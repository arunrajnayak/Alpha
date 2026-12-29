/**
 * Backfill missing StockHistory candles for traded portfolio symbols using Upstox.
 *
 * Compares existing StockHistory dates (normalized to IST YYYY-MM-DD to handle
 * both legacy T18:30:00Z and newer T00:00:00Z timestamps) against Upstox v3
 * daily candles. Inserts only missing dates after verifying scale consistency
 * against the nearest overlapping StockHistory close.
 *
 * Usage:
 *   npx tsx scripts/backfill-stock-history-gaps.ts --dry-run
 *   npx tsx scripts/backfill-stock-history-gaps.ts
 *   npx tsx scripts/backfill-stock-history-gaps.ts --symbol=KOTAKBANK
 */

import { config } from 'dotenv';
config({ path: '.env.local' });
config({ path: '.env' });

import { prisma, chunkArray } from './lib/db';

const DRY_RUN = process.argv.includes('--dry-run');
const ONLY_SYMBOL = process.argv
  .find((a) => a.startsWith('--symbol='))
  ?.slice('--symbol='.length)
  .toUpperCase();
const CONCURRENCY = 4;
const STAGGER_MS = 150;
const SCALE_TOLERANCE = 0.05; // 5% max diff vs nearest overlapping close

interface Candle {
  date: string;
  close: number;
}

function getAccessToken(): string {
  const token = process.env.UPSTOX_ANALYTICS_TOKEN;
  if (!token) throw new Error('Missing UPSTOX_ANALYTICS_TOKEN in env');
  return token;
}

function istYmd(date: Date): string {
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function fetchCandles(
  instrumentKey: string,
  fromDate: string,
  toDate: string,
  token: string,
): Promise<Candle[]> {
  const encoded = encodeURIComponent(instrumentKey);
  const url = `https://api.upstox.com/v3/historical-candle/${encoded}/days/1/${toDate}/${fromDate}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`HTTP ${res.status}: ${txt.slice(0, 120)}`);
  }
  const json = await res.json();
  return (json.data?.candles ?? [])
    .map((c: (string | number)[]) => ({
      date: (c[0] as string).slice(0, 10),
      close: Number(c[4]),
    }))
    .filter((c: Candle) => Number.isFinite(c.close) && c.close > 0);
}

async function withConcurrency<T>(
  items: T[],
  concurrency: number,
  staggerMs: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      await fn(items[i]);
    }
  }
  const workers: Promise<void>[] = [];
  for (let w = 0; w < Math.min(concurrency, items.length); w++) {
    if (w > 0) await new Promise((r) => setTimeout(r, staggerMs));
    workers.push(worker());
  }
  await Promise.all(workers);
}

function nearestOverlapRatio(
  targetDate: string,
  existingByDay: Map<string, number>,
  candlesByDay: Map<string, number>,
): number | null {
  const targetMs = Date.parse(targetDate);
  let bestDist = Infinity;
  let bestRatio: number | null = null;
  for (const [day, existingClose] of existingByDay) {
    const upstoxClose = candlesByDay.get(day);
    if (!upstoxClose) continue;
    const dist = Math.abs(Date.parse(day) - targetMs);
    if (dist < bestDist) {
      bestDist = dist;
      bestRatio = existingClose / upstoxClose;
    }
  }
  return bestRatio;
}

async function main() {
  const token = getAccessToken();
  const today = istYmd(new Date());

  const [txRows, mappings, screenerKeys, msKeys, amfiRows] = await Promise.all([
    prisma.transaction.findMany({ select: { symbol: true, type: true, newSymbol: true } }),
    prisma.symbolMapping.findMany({ select: { oldSymbol: true, newSymbol: true } }),
    prisma.$queryRaw<{ symbol: string; instrumentKey: string }[]>`
      SELECT symbol, instrumentKey FROM ScreenerPrice GROUP BY symbol
    `,
    prisma.$queryRaw<{ symbol: string; instrumentKey: string }[]>`
      SELECT symbol, instrumentKey FROM MomentumScore GROUP BY symbol
    `,
    prisma.aMFIClassification.findMany({ select: { symbol: true, isin: true } }),
  ]);

  const aliasMap = new Map<string, string>();
  for (const m of mappings) aliasMap.set(m.oldSymbol, m.newSymbol);
  for (const t of txRows) {
    if (t.type === 'SYMBOL_CHANGE' && t.newSymbol) aliasMap.set(t.symbol, t.newSymbol);
  }
  const resolve = (s: string) => {
    let cur = s;
    const seen = new Set<string>();
    while (aliasMap.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = aliasMap.get(cur)!;
    }
    return cur;
  };

  const keyBySymbol = new Map<string, string>();
  for (const r of amfiRows) {
    if (r.isin) keyBySymbol.set(resolve(r.symbol), `NSE_EQ|${r.isin}`);
  }
  for (const r of msKeys) keyBySymbol.set(resolve(r.symbol), r.instrumentKey);
  for (const r of screenerKeys) keyBySymbol.set(resolve(r.symbol), r.instrumentKey);

  let symbols = [...new Set(txRows.map((t) => resolve(t.symbol)))].sort();
  if (ONLY_SYMBOL) symbols = symbols.filter((s) => s === ONLY_SYMBOL);

  console.log(`\nChecking StockHistory gaps for ${symbols.length} symbol(s) through ${today}${DRY_RUN ? ' (DRY RUN)' : ''}\n`);

  let totalInserted = 0;
  let totalSkippedScale = 0;
  let totalNoKey = 0;
  let totalErrors = 0;
  let symbolsWithGaps = 0;

  await withConcurrency(symbols, CONCURRENCY, STAGGER_MS, async (symbol) => {
    const instrumentKey = keyBySymbol.get(symbol);
    if (!instrumentKey) {
      totalNoKey++;
      return;
    }

    try {
      const existingRows = await prisma.stockHistory.findMany({
        where: { symbol },
        select: { date: true, close: true },
        orderBy: { date: 'asc' },
      });
      if (existingRows.length === 0) return;

      const existingByDay = new Map<string, number>();
      for (const row of existingRows) {
        const day = istYmd(row.date);
        if (row.close > 0 && Number.isFinite(row.close)) existingByDay.set(day, row.close);
      }
      const fromDate = [...existingByDay.keys()].sort()[0];
      if (!fromDate) return;

      const candles = await fetchCandles(instrumentKey, fromDate, today, token);
      if (candles.length === 0) return;

      const candlesByDay = new Map(candles.map((c) => [c.date, c.close]));
      const missing = candles.filter((c) => c.date >= fromDate && !existingByDay.has(c.date));
      if (missing.length === 0) return;

      const toInsert: { symbol: string; date: Date; close: number }[] = [];
      let scaleSkipped = 0;

      for (const c of missing) {
        const ratio = nearestOverlapRatio(c.date, existingByDay, candlesByDay);
        if (ratio === null || Math.abs(ratio - 1) > SCALE_TOLERANCE) {
          scaleSkipped++;
          console.warn(
            `  [SKIP scale mismatch] ${symbol} ${c.date}: upstox=${c.close}, nearest ratio=${ratio?.toFixed(3) ?? 'n/a'}`,
          );
          continue;
        }
        toInsert.push({
          symbol,
          date: new Date(`${c.date}T00:00:00.000Z`),
          close: c.close,
        });
      }

      if (toInsert.length > 0) {
        symbolsWithGaps++;
        console.log(
          `  ${symbol}: ${toInsert.length} missing candle(s) ${DRY_RUN ? '(would insert)' : '(inserting)'}` +
            (toInsert.length <= 5 ? ` [${toInsert.map((r) => r.date.toISOString().slice(0, 10)).join(', ')}]` : ''),
        );
        if (!DRY_RUN) {
          for (const chunk of chunkArray(toInsert, 50)) {
            await prisma.stockHistory.createMany({ data: chunk });
          }
        }
      }

      totalInserted += toInsert.length;
      totalSkippedScale += scaleSkipped;
    } catch (err) {
      totalErrors++;
      console.error(`  [ERROR] ${symbol}: ${(err as Error).message}`);
    }
  });

  console.log(`\nDone.`);
  console.log(`  Symbols with gaps:   ${symbolsWithGaps}`);
  console.log(`  Candles ${DRY_RUN ? 'to insert' : 'inserted'}:  ${totalInserted}`);
  console.log(`  Skipped (scale):     ${totalSkippedScale}`);
  console.log(`  No instrument key:   ${totalNoKey}`);
  console.log(`  Errors:              ${totalErrors}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
