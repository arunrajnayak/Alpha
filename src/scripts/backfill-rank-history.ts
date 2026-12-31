/**
 * Recompute both Hybrid universes and active scores from the latest 50 stored sessions.
 * Uses current holdings, caps, series and last known circuit bands as historical proxies.
 * Run with node_modules/.bin/tsx src/scripts/backfill-rank-history.ts
 */
import { rankHybrid, residualMomentum, passesHybridEntry, type HybridScore, type Bar } from '../lib/screener/hybrid';
import { loadNiftyReturns } from '../lib/screener/benchmark';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

const envLocalPath = path.resolve(__dirname, '../../.env.local');
const envPath      = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath });
} else if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

// Mock Next.js server internals so we can import db/scoring outside Next.js
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const Module  = require('module');
const _orig   = Module._load;

Module._load = function(req: string, parent: any, isMain: boolean) {
  if (req === 'server-only') return {};
  if (req === 'next/cache')  return { unstable_cache: (fn: any) => fn, revalidateTag: () => {}, revalidatePath: () => {} };
  if (req === 'next/server') return {};
  return _orig(req, parent, isMain);
};

const DAYS_TO_BACKFILL = 50;

function findLastIndex(dates: string[], targetDate: string): number {
  let low = 0, high = dates.length - 1, ans = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (dates[mid] <= targetDate) {
      ans = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return ans;
}

interface SymbolData {
  symbol: string;
  bars: Bar[];
  dates: string[];
  closes: number[];
  highs: number[];
  volumes: number[];
}

async function main() {
  const { prisma, chunkArray } = await import('../lib/db');
  const nifty = await loadNiftyReturns(prisma);
  const { scoreStock, PARAMS, isETFWhitelisted } = await import('../lib/screener/scoring');
  const { getBESymbols, getAllInstrumentData } = await import('../lib/instrument-service');

  const t0 = Date.now();
  console.log(`\n=== Rank History Backfill (50 Trading Days) ===`);
  console.log(`Rules: Mcap >= ₹${PARAMS.mcapMinCr.toLocaleString()} Cr | BE & 5% Circuit excluded unless in portfolio`);
  console.log(`Scoring: Hybrid 30/70, skipMonths=${PARAMS.skipMonths}`);

  // ── 1. Load active portfolio holdings ─────────────────────────────────────
  console.log('\n[1/6] Loading portfolio holdings...');
  const txns = await prisma.transaction.findMany({ select: { symbol: true, type: true, quantity: true } });
  const qtyMap = new Map<string, number>();
  for (const t of txns) {
    const q = qtyMap.get(t.symbol) ?? 0;
    qtyMap.set(t.symbol, t.type === 'BUY' ? q + t.quantity : q - t.quantity);
  }
  const portfolioSymbols = new Set([...qtyMap.entries()].filter(([, q]) => q > 0.01).map(([s]) => s));
  console.log(`  ${portfolioSymbols.size} active portfolio holdings found`);

  // ── 2. Load BE symbols, circuit bands & stored ATH ─────────────────────────
  console.log('\n[2/6] Loading BE symbols, circuit bands & ATH...');
  const [beSymbols, circuitScores, athRows] = await Promise.all([
    getBESymbols(),
    prisma.momentumScore.findMany({
      where: { circuitBandPct: { not: null } },
      select: { symbol: true, circuitBandPct: true },
      distinct: ['symbol'],
      orderBy: { computedDate: 'desc' },
    }),
    prisma.stockATH.findMany({ select: { symbol: true, ath: true, athDate: true } }),
  ]);
  const circuitMap = new Map<string, number>();
  for (const s of circuitScores) {
    if (s.circuitBandPct !== null) circuitMap.set(s.symbol, s.circuitBandPct);
  }
  const athMap = new Map(athRows.map(r => [r.symbol, r]));
  console.log(`  ${beSymbols.size} BE symbols | ${circuitMap.size} circuit bands | ${athMap.size} ATH entries`);

  // ── 3. Load all price data once into column arrays ─────────────────────────
  console.log('\n[3/6] Loading price data...');
  const symbols = await prisma.screenerPrice.groupBy({ by: ['symbol'] });
  const instruments = await getAllInstrumentData(symbols.map(s => s.symbol));
  const allPrices = [];
  for (const batch of chunkArray(symbols, 100)) {
    const prices = await prisma.screenerPrice.findMany({
      where: { symbol: { in: batch.map(s => s.symbol) } },
      orderBy: [{ symbol: 'asc' }, { date: 'asc' }],
      select: { symbol: true, instrumentKey: true, date: true, open: true, low: true, close: true, high: true, volume: true, upperCircuitLimit: true, lowerCircuitLimit: true },
    });
    allPrices.push(...prices);
  }
  console.log(`  Loaded ${allPrices.length.toLocaleString()} price rows`);

  const keys = new Map(allPrices.map(p => [p.symbol, p.instrumentKey]));
  const symbolMap = new Map<string, SymbolData>();
  for (const p of allPrices) {
    let d = symbolMap.get(p.symbol);
    if (!d) {
      d = { symbol: p.symbol, bars: [], dates: [], closes: [], highs: [], volumes: [] };
      symbolMap.set(p.symbol, d);
    }
    d.bars.push(p);
    d.dates.push(p.date);
    d.closes.push(p.close);
    d.highs.push(p.high);
    d.volumes.push(p.volume);
  }
  console.log(`  ${symbolMap.size} symbols organized`);

  // ── 4. Determine 50 most recent trading dates ─────────────────────────────
  console.log('\n[4/6] Identifying trading dates...');
  const allDates = [...new Set(allPrices.map(p => p.date))].sort();
  const tradingDates = allDates.slice(-DAYS_TO_BACKFILL);
  console.log(`  Date range: ${tradingDates[0]} → ${tradingDates[tradingDates.length - 1]} (${tradingDates.length} trading days)`);

  // ── 5. Load current market caps ───────────────────────────────────────────
  console.log('\n[5/6] Loading market caps...');
  const mcapRows = await prisma.stockMarketCap.findMany({
    select: { symbol: true, marketCap: true },
  });
  const mcapMap = new Map(mcapRows.map(r => [r.symbol, r.marketCap]));
  console.log(`  ${mcapMap.size} symbols with mcap data`);

  // ── 6. For each historical date, score → rank → insert ───────────────────
  console.log('\n[6/6] Scoring and backfilling ranking history...\n');

  const latest = tradingDates.at(-1);
  if (!latest || tradingDates.length !== DAYS_TO_BACKFILL || tradingDates.some(d => !nifty.has(d))) {
    throw new Error('Need 50 complete trading dates with matching NIFTY50 history before replacing ranks');
  }
  const active = await prisma.momentumScore.findMany({
    where: { isActive: true },
    select: { symbol: true, companyName: true, marketCapCategory: true, computedDate: true },
  });
  const meta = new Map(active.map(r => [r.symbol, r]));
  if (active.some(r => r.computedDate > latest)) throw new Error('Prices older than published rankings');
  type Ranked = { symbol: string; score: HybridScore; isStrictlyEligible?: boolean };
  const snapshots = [];
  const ranks = new Map<string, number[]>();
  const previous = new Map<string, number>();
  const current: import('@prisma/client').Prisma.MomentumScoreCreateManyInput[] = [];
  let totalInserted = 0;

  for (let di = 0; di < tradingDates.length; di++) {
    const date = tradingDates[di];
    const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
    process.stdout.write(`  [${di + 1}/${tradingDates.length}] ${date} (${elapsed}s) `);

    const filteredScored: Ranked[] = [];
    const allScored:      Ranked[] = [];

    for (const [symbol, data] of symbolMap) {
      const mcap = mcapMap.get(symbol);
      const isEtf = isETFWhitelisted(symbol);
      const inPortfolio = portfolioSymbols.has(symbol);

      // Fast mcap gate: must have mcap >= 1500 Cr, ETF, or in portfolio
      const passesMcap = (mcap !== undefined && mcap >= PARAMS.mcapMinCr) || isEtf || inPortfolio;
      if (!passesMcap) continue;

      // Fast binary search for date boundary
      const lastIdx = findLastIndex(data.dates, date);
      if (lastIdx < 247 || data.dates[lastIdx] !== date) continue; // Need at least 248 candles

      const bars = data.bars.slice(0, lastIdx + 1);
      const momentum = residualMomentum(bars, nifty);
      if (!momentum) continue;

      // Fast native slice
      const sliceCloses = data.closes.slice(0, lastIdx + 1);
      const sliceHighs = data.highs.slice(0, lastIdx + 1);
      const sliceVolumes = data.volumes.slice(0, lastIdx + 1);
      const ath = athMap.get(symbol);
      const storedAth = ath && ath.athDate <= date ? ath.ath : undefined;

      // All-universe scoring (skipFilters: true)
      const passesMcapAll = (mcap !== undefined && mcap >= PARAMS.mcapMinCr) || isEtf;
      if (passesMcapAll) {
        const allResult = scoreStock(sliceCloses, sliceHighs, sliceVolumes, symbol, storedAth, { skipFilters: true });
        if (allResult) {
          allScored.push({ symbol, score: { ...allResult, ...momentum } });
        }
      }

      // Filtered (All Ranked) scoring:
      // Exclude BE and narrow circuit (< 15%) UNLESS held in portfolio
      const isBE = beSymbols.has(symbol) || instruments.get(symbol)?.instrumentType === 'BZ' || /-B[EZ]$/.test(symbol);
      const bandPct = circuitMap.get(symbol);
      const isNarrowCircuit = bandPct !== undefined && bandPct < 15;

      const passesBE = !isBE || inPortfolio;
      const passesCircuit = !isNarrowCircuit || inPortfolio;
      if (!passesBE || !passesCircuit) continue;
      const passesEntry = isEtf || passesHybridEntry(bars);
      if (!inPortfolio && !passesEntry) continue;
      const isStrictlyEligible = passesMcapAll && !isBE && !isNarrowCircuit && passesEntry;

      // Score with entry filters (200 DMA, min price, ATH proximity, volume)
      const filtResult = scoreStock(sliceCloses, sliceHighs, sliceVolumes, symbol, storedAth);
      if (filtResult) {
        filteredScored.push({ symbol, score: { ...filtResult, ...momentum }, isStrictlyEligible });
      }
    }

    // Sort by composite score descending → assign ranks
    rankHybrid(filteredScored, filteredScored.filter(s => s.isStrictlyEligible));
    rankHybrid(allScored);

    function snapshot(scored: Ranked[], rankType: 'filtered' | 'all') {
      return scored.map(({ symbol, score }, idx) => {
        const rank = idx + 1;
        const key = rankType + ':' + symbol;
        const history = ranks.get(key) ?? [];
        history.push(rank);
        ranks.set(key, history);
        if (di === DAYS_TO_BACKFILL - 2) previous.set(key, rank);
        if (date === latest) {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { residual: _residual, ...metrics } = score;
          const data = symbolMap.get(symbol)!;
          current.push({
            ...metrics, symbol, rank, rankType, computedDate: date, isActive: true,
            instrumentKey: keys.get(symbol)!,
            companyName: instruments.get(symbol)?.name ?? meta.get(symbol)?.companyName ?? symbol,
            marketCapCr: mcapMap.get(symbol) ?? 0,
            marketCapCategory: meta.get(symbol)?.marketCapCategory ?? null,
            circuitBandPct: circuitMap.get(symbol) ?? null,
            sparklineData: JSON.stringify(data.closes.slice(-50)),
            prevRank: previous.get(key) ?? null,
            appearances: history.length, bestRank: Math.min(...history),
            avgRank50d: history.reduce((sum, n) => sum + n, 0) / history.length,
            t50Pct: 100 * history.filter(n => n <= 50).length / history.length,
            t100Pct: 100 * history.filter(n => n <= 100).length / history.length,
          });
        }
        return { symbol, date, rank, rankType, compositeScore: score.compositeScore };
      });
    }
    const rows = [...snapshot(filteredScored, 'filtered'), ...snapshot(allScored, 'all')];
    snapshots.push({ date, rows });
    totalInserted += rows.length;
    console.log(`→ filtered=${filteredScored.length}, all=${allScored.length}`);
  }

  // Prepare all sessions before any writes. Replace each date atomically.
  const types = ['filtered', 'all'];
  for (const { date, rows } of snapshots) {
    await prisma.$transaction(async tx => {
      await tx.rankingHistory.deleteMany({ where: { date, rankType: { in: types } } });
      for (const data of chunkArray(rows, 150)) await tx.rankingHistory.createMany({ data });
    }, { timeout: 60000 });
  }
  await prisma.$transaction(async tx => {
    await tx.momentumScore.updateMany({ where: { isActive: true, rankType: { in: types } }, data: { isActive: false } });
    await tx.momentumScore.deleteMany({ where: { computedDate: latest, rankType: { in: types } } });
    for (const data of chunkArray(current, 30)) await tx.momentumScore.createMany({ data });
    await tx.rankingHistory.deleteMany({ where: { date: { lt: tradingDates[0] }, rankType: { in: types } } });
  }, { timeout: 120000 });

  const counts = await prisma.rankingHistory.groupBy({
    by: ['date', 'rankType'], where: { rankType: { in: types } }, _count: true,
  });
  const stored = await prisma.momentumScore.findMany({
    where: { isActive: true, rankType: { in: types } },
    select: { symbol: true, rankType: true, computedDate: true, rank: true, compositeScore: true },
  });
  const expected = new Map(current.map(r => [r.rankType + ':' + r.symbol, r]));
  if (counts.length !== 100 || counts.reduce((n, c) => n + c._count, 0) !== totalInserted ||
      stored.length !== current.length || stored.some(r => {
        const row = expected.get(r.rankType + ':' + r.symbol);
        return r.computedDate !== latest || r.rank !== row?.rank || Math.abs(r.compositeScore - row.compositeScore) > 1e-9;
      })) throw new Error('Hybrid ranking verification failed');
  console.log(`Verified ${stored.length} active rankings for ${latest} and ${totalInserted} history rows across 50 sessions.`);
  await prisma.$disconnect();
}

main().catch(err => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
