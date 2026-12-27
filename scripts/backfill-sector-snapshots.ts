/**
 * Backfill sectorAllocation JSON for ALL WeeklyPortfolioSnapshot and MonthlyPortfolioSnapshot rows.
 *
 * Recomputes each historical snapshot's sector breakdown directly from:
 *   Transaction + StockHistory + SymbolMapping + current SectorMapping
 *
 * Explicitly IGNORES DATA_LOCK_DATE and updates ONLY the `sectorAllocation` column.
 * All financial metrics (totalEquity, nav, xirr, pnl, market-cap %, etc.) remain untouched.
 *
 * Usage:
 *   npx tsx scripts/backfill-sector-snapshots.ts --dry-run
 *   npx tsx scripts/backfill-sector-snapshots.ts
 */

import { config } from 'dotenv';
import { join } from 'path';
import * as fs from 'fs';

const envLocalPath = join(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  config({ path: envLocalPath });
}
config();

import type { SectorAllocation } from '../src/lib/types';

const DRY_RUN = process.argv.includes('--dry-run');
const UPDATE_CHUNK_SIZE = 10;

function toDateKey(d: Date): string {
  return d.toISOString().split('T')[0];
}

function buildSectorAllocations(
  holdings: Map<string, { qty: number; invested: number }>,
  getLatestClose: (symbol: string, dateKey: string) => number,
  sectorMap: Map<string, string>,
  resolveSymbol: (s: string) => string,
  dateKey: string,
  roundEquity: (v: number) => number,
  roundPercent: (v: number) => number
): SectorAllocation[] {
  const sectorTotals = new Map<string, { value: number; count: number }>();
  let totalValue = 0;

  for (const [symbol, state] of holdings.entries()) {
    if (state.qty <= 0.001) continue;
    const price = getLatestClose(symbol, dateKey);
    const value = state.qty * price;
    if (value <= 0) continue;

    const resolved = resolveSymbol(symbol);
    const sector = sectorMap.get(symbol) || sectorMap.get(resolved) || 'Unknown';
    const existing = sectorTotals.get(sector) || { value: 0, count: 0 };
    existing.value += value;
    existing.count += 1;
    sectorTotals.set(sector, existing);
    totalValue += value;
  }

  return Array.from(sectorTotals.entries())
    .map(([sector, data]) => ({
      sector,
      value: roundEquity(data.value),
      count: data.count,
      allocation: roundPercent(totalValue > 0 ? (data.value / totalValue) * 100 : 0),
      dayChangePercent: 0,
    }))
    .sort((a, b) => b.value - a.value);
}

async function main() {
  const { prisma, chunkArray } = await import('../src/lib/db');
  const { PortfolioEngine } = await import('../src/lib/portfolio-engine');
  const { getSymbolResolver } = await import('../src/lib/amfi');
  const { roundEquity, roundPercent } = await import('../src/lib/precision-utils');

  try {
  console.log(`🚀 Backfilling historical sectorAllocation JSON (dryRun=${DRY_RUN}, ignores DATA_LOCK_DATE)\n`);

  const [transactions, symbolMappings, sectorMappings, weeklySnapshots, monthlySnapshots] =
    await Promise.all([
      prisma.transaction.findMany({ orderBy: { date: 'asc' } }),
      prisma.symbolMapping.findMany(),
      prisma.sectorMapping.findMany({ select: { symbol: true, sector: true } }),
      prisma.weeklyPortfolioSnapshot.findMany({
        orderBy: { date: 'asc' },
        select: { id: true, date: true, sectorAllocation: true },
      }),
      prisma.monthlyPortfolioSnapshot.findMany({
        orderBy: { date: 'asc' },
        select: { id: true, date: true, sectorAllocation: true },
      }),
    ]);

  const resolveSymbol = getSymbolResolver(symbolMappings);

  // Build sectorMap with bidirectional SymbolMapping propagation
  const sectorMap = new Map<string, string>();
  for (const row of sectorMappings) {
    sectorMap.set(row.symbol, row.sector);
  }
  for (const m of symbolMappings) {
    const oldSector = sectorMap.get(m.oldSymbol);
    const newSector = sectorMap.get(m.newSymbol);
    if (oldSector && !newSector) sectorMap.set(m.newSymbol, oldSector);
    else if (newSector && !oldSector) sectorMap.set(m.oldSymbol, newSector);
  }

  // Load StockHistory for all traded/resolved symbols
  const tradedSymbols = new Set<string>();
  for (const tx of transactions) {
    tradedSymbols.add(tx.symbol);
    tradedSymbols.add(resolveSymbol(tx.symbol));
  }

  const priceHistoryBySymbol = new Map<string, Array<{ dateKey: string; close: number }>>();
  for (const chunk of chunkArray(Array.from(tradedSymbols), 500)) {
    const rows = await prisma.stockHistory.findMany({
      where: { symbol: { in: chunk } },
      orderBy: { date: 'asc' },
      select: { symbol: true, date: true, close: true },
    });
    for (const r of rows) {
      let arr = priceHistoryBySymbol.get(r.symbol);
      if (!arr) {
        arr = [];
        priceHistoryBySymbol.set(r.symbol, arr);
      }
      arr.push({ dateKey: toDateKey(r.date), close: r.close });
    }
  }

  const getLatestClose = (symbol: string, dateKey: string): number => {
    const candidates = [symbol, resolveSymbol(symbol)];
    for (const sym of candidates) {
      const series = priceHistoryBySymbol.get(sym);
      if (!series || series.length === 0) continue;
      // Binary search for last dateKey <= target
      let lo = 0;
      let hi = series.length - 1;
      let best = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (series[mid].dateKey <= dateKey) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (best >= 0) return series[best].close;
    }
    return 0;
  };

  // Replay transactions chronologically against combined snapshot dates
  interface SnapshotTarget {
    kind: 'weekly' | 'monthly';
    id: number;
    dateKey: string;
    oldJson: string | null;
  }
  const targets: SnapshotTarget[] = [
    ...weeklySnapshots.map((s) => ({
      kind: 'weekly' as const,
      id: s.id,
      dateKey: toDateKey(s.date),
      oldJson: s.sectorAllocation,
    })),
    ...monthlySnapshots.map((s) => ({
      kind: 'monthly' as const,
      id: s.id,
      dateKey: toDateKey(s.date),
      oldJson: s.sectorAllocation,
    })),
  ].sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const engine = new PortfolioEngine();
  let txIdx = 0;
  const weeklyUpdates: Array<{ id: number; json: string }> = [];
  const monthlyUpdates: Array<{ id: number; json: string }> = [];
  const unknownCounts = new Map<string, number>();

  for (const target of targets) {
    while (txIdx < transactions.length && toDateKey(transactions[txIdx].date) <= target.dateKey) {
      const tx = transactions[txIdx++];
      engine.processTransaction({ ...tx, symbol: resolveSymbol(tx.symbol) });
    }

    const allocations = buildSectorAllocations(
      engine.holdings,
      getLatestClose,
      sectorMap,
      resolveSymbol,
      target.dateKey,
      roundEquity,
      roundPercent
    );

    const unknown = allocations.find((a) => a.sector === 'Unknown');
    if (unknown) {
      unknownCounts.set(target.dateKey, unknown.allocation);
    }

    const newJson = JSON.stringify(allocations);
    if (newJson !== target.oldJson) {
      if (target.kind === 'weekly') weeklyUpdates.push({ id: target.id, json: newJson });
      else monthlyUpdates.push({ id: target.id, json: newJson });
    }
  }

  console.log(
    `📊 Weekly snapshots:  ${weeklySnapshots.length} total | ${weeklyUpdates.length} to update`
  );
  console.log(
    `📊 Monthly snapshots: ${monthlySnapshots.length} total | ${monthlyUpdates.length} to update`
  );

  if (unknownCounts.size > 0) {
    const latestUnknown = Array.from(unknownCounts.entries()).slice(-5);
    console.log(`\n⚠️  Snapshots containing "Unknown" sector (${unknownCounts.size} snapshots):`);
    for (const [d, pct] of latestUnknown) {
      console.log(`  - ${d}: ${pct.toFixed(1)}% Unknown`);
    }
  }

  if (targets.length > 0) {
    const lastWeekly = weeklyUpdates[weeklyUpdates.length - 1];
    if (lastWeekly) {
      const parsed: SectorAllocation[] = JSON.parse(lastWeekly.json);
      console.log('\n🔍 Sample (latest changed weekly snapshot):');
      for (const a of parsed.slice(0, 10)) {
        console.log(`  ${a.sector.padEnd(32)} ${a.allocation.toFixed(1)}% (${a.count} stocks)`);
      }
    }
  }

  if (DRY_RUN) {
    console.log('\n✅ Dry run complete — no database writes performed.');
    return;
  }

  for (const chunk of chunkArray(weeklyUpdates, UPDATE_CHUNK_SIZE)) {
    await Promise.all(
      chunk.map((u) =>
        prisma.weeklyPortfolioSnapshot.update({
          where: { id: u.id },
          data: { sectorAllocation: u.json },
        })
      )
    );
  }

  for (const chunk of chunkArray(monthlyUpdates, UPDATE_CHUNK_SIZE)) {
    await Promise.all(
      chunk.map((u) =>
        prisma.monthlyPortfolioSnapshot.update({
          where: { id: u.id },
          data: { sectorAllocation: u.json },
        })
      )
    );
  }

  console.log(
    `\n✅ Backfill complete! Updated ${weeklyUpdates.length} weekly and ${monthlyUpdates.length} monthly snapshots.`
  );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Snapshot backfill failed:', err);
  process.exitCode = 1;
});
