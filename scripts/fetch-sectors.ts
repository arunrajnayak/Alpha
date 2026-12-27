/**
 * Fetch and backfill sector mappings from Upstox Company Fundamentals Profile API.
 *
 * Usage:
 *   npx tsx scripts/fetch-sectors.ts --scope=portfolio --dry-run   # Phase 1 comparison (zero DB writes)
 *   npx tsx scripts/fetch-sectors.ts --scope=portfolio             # Update traded/held symbols only
 *   npx tsx scripts/fetch-sectors.ts --scope=all                   # Full NSE universe (chunked w/ cooldown)
 *   npx tsx scripts/fetch-sectors.ts --scope=all --chunk-size=1000 # Override chunk size
 *
 * Environment: requires .env.local with DATABASE_URL (Turso), TURSO_AUTH_TOKEN, UPSTOX_ANALYTICS_TOKEN.
 */

import { config } from 'dotenv';
import { join } from 'path';
import * as fs from 'fs';

const envLocalPath = join(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  config({ path: envLocalPath });
}
config();

import type { SectorComparisonRow } from '../src/app/actions/sectors';

function parseArgs(argv: string[]) {
  const args = new Map<string, string>();
  for (const raw of argv.slice(2)) {
    if (raw.startsWith('--')) {
      const [key, val] = raw.slice(2).split('=');
      args.set(key, val ?? 'true');
    }
  }
  const scope = args.get('scope') === 'portfolio' ? 'portfolio' : 'all';
  const dryRun = args.get('dry-run') === 'true';
  const chunkSizeRaw = Number(args.get('chunk-size'));
  const chunkSize = Number.isFinite(chunkSizeRaw) && chunkSizeRaw > 0
    ? chunkSizeRaw
    : (scope === 'portfolio' ? 500 : 1200);
  const staleDaysRaw = Number(args.get('stale-days'));
  const staleDays = Number.isFinite(staleDaysRaw) && staleDaysRaw >= 0 ? staleDaysRaw : 25;
  const cooldownMsRaw = Number(args.get('cooldown-minutes'));
  const cooldownMinutes = Number.isFinite(cooldownMsRaw) && cooldownMsRaw > 0 ? cooldownMsRaw : 31;

  return { scope: scope as 'all' | 'portfolio', dryRun, chunkSize, staleDays, cooldownMinutes };
}

function printComparisonTable(rows: SectorComparisonRow[]) {
  console.log('\n📋 Zerodha (DB) vs. Upstox Sector Comparison:');
  console.log('─'.repeat(108));
  console.log(
    `${'SYMBOL'.padEnd(16)} ${'ISIN'.padEnd(14)} ${'EXCH'.padEnd(5)} ${'ZERODHA (DB)'.padEnd(28)} ${'UPSTOX'.padEnd(28)} STATUS`
  );
  console.log('─'.repeat(108));

  for (const r of rows) {
    console.log(
      `${r.symbol.padEnd(16)} ${(r.isin ?? '-').padEnd(14)} ${r.exchange.padEnd(5)} ` +
      `${(r.oldSector ?? '(none)').slice(0, 27).padEnd(28)} ` +
      `${(r.newRawSector ?? '(none)').slice(0, 27).padEnd(28)} ${r.status}`
    );
  }
  console.log('─'.repeat(108));

  const counts = new Map<string, number>();
  const oldSectors = new Set<string>();
  const newSectors = new Set<string>();
  for (const r of rows) {
    counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
    if (r.oldSector) oldSectors.add(r.oldSector);
    if (r.newRawSector) newSectors.add(r.newRawSector);
  }

  console.log('\n📊 Summary:');
  console.log(`  Total compared:        ${rows.length}`);
  console.log(`  Unique Zerodha labels: ${oldSectors.size}`);
  console.log(`  Unique Upstox labels:  ${newSectors.size}`);
  for (const [status, cnt] of Array.from(counts.entries()).sort()) {
    console.log(`  ${status.padEnd(22)} ${cnt}`);
  }

  if (newSectors.size > 0) {
    console.log('\n🏷️  Upstox sector labels seen:');
    for (const s of Array.from(newSectors).sort()) {
      console.log(`  - ${s}`);
    }
  }
}

async function main() {
  const { prisma } = await import('../src/lib/db');
  const { refreshSectorMappings } = await import('../src/app/actions/sectors');
  const { scope, dryRun, chunkSize, staleDays, cooldownMinutes } = parseArgs(process.argv);

  try {
  console.log(
    `🚀 Upstox Sector Fetch CLI (scope=${scope}, dryRun=${dryRun}, chunkSize=${chunkSize}, staleDays=${staleDays})\n`
  );

  if (dryRun) {
    const result = await refreshSectorMappings({
      scope,
      maxRequests: chunkSize,
      staleDays,
      dryRun: true,
    });

    if (!result.success) {
      console.error('❌ Dry run failed:', result.error);
      process.exitCode = 1;
      return;
    }

    if (result.comparisons) {
      printComparisonTable(result.comparisons);
    }

    if (result.errors.length > 0) {
      console.log(`\n⚠️  Errors (${result.errors.length}):`);
      for (const e of result.errors.slice(0, 20)) console.log(`  - ${e}`);
    }
    return;
  }

  let iteration = 1;
  while (true) {
    console.log(`\n── Chunk ${iteration} ────────────────────────────────────────────`);
    const result = await refreshSectorMappings({
      scope,
      maxRequests: chunkSize,
      staleDays,
      dryRun: false,
    });

    if (!result.success) {
      console.error('❌ Refresh failed:', result.error);
      process.exitCode = 1;
      return;
    }

    console.log(
      `✅ Updated: ${result.updated} | Skipped: ${result.skipped} | Remaining: ${result.remaining} | ` +
      `Pruned: ${result.pruned} | Legacy protected: ${result.legacyProtected} | Errors: ${result.errors.length}`
    );

    if (result.remaining <= 0 && !result.rateLimited) {
      console.log('\n🎉 Full sector sync complete!');
      break;
    }

    if (scope === 'portfolio' && !result.rateLimited && result.remaining <= 0) {
      break;
    }

    console.log(
      `⏳ ${result.rateLimited ? 'Rate limited —' : 'Quota window complete —'} sleeping ${cooldownMinutes} min before next chunk...`
    );
    await new Promise((resolve) => setTimeout(resolve, cooldownMinutes * 60 * 1000));
    iteration++;
  }

  const sectorCounts = await prisma.sectorMapping.groupBy({
    by: ['sector'],
    _count: { symbol: true },
    orderBy: { _count: { symbol: 'desc' } },
  });

  console.log('\n📊 Sector Summary (Top 30):');
  console.log('─'.repeat(48));
  for (const { sector, _count } of sectorCounts.slice(0, 30)) {
    console.log(`  ${sector.padEnd(36)} ${_count.symbol} stocks`);
  }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
