'use server';

import { prisma, chunkArray } from '@/lib/db';
import { revalidateTag } from 'next/cache';
import { logger } from '@/lib/logger';
import { fetchCompanyProfileByISIN } from '@/lib/upstox-client';
import {
  ensureInstrumentMaster,
  getAllSymbols,
  getInstrumentData,
} from '@/lib/instrument-service';
import { withConcurrency } from '@/lib/screener/utils';

const sectorsLogger = logger.scope('Sectors');

const EQUITY_TYPES = new Set(['EQ', 'BE', 'BZ', 'SM', 'ST']);
const DEFAULT_MAX_REQUESTS = 450; // Safe inside Vercel 300s & Upstox 2000 req/30 min
const DEFAULT_STALE_DAYS = 25;    // Monthly refresh cycle
const CONCURRENCY = 3;            // Matches screener/prices.ts Cloudflare-safe pacing
const STAGGER_MS = 300;
const THROTTLE_MS = 300;
const UPSERT_CHUNK_SIZE = 10;

/**
 * Canonical normalization map: lowercased Upstox `rawSector` -> broad portfolio bucket.
 * Collapses duplicate/variant spellings (e.g. Bank/Banks, Metal/Metals, IT - Software/IT-Software)
 * and keeps sector charts aligned with `src/lib/sector-display.ts`.
 * Any unmapped raw label passes through as-is so it can be audited via GROUP BY rawSector.
 */
const UPSTOX_SECTOR_NORMALIZATION: Record<string, string> = {
  // Agriculture
  'agriculture': 'Agriculture',

  // Auto Ancillary
  'auto ancillary': 'Auto Ancillary',
  'auto ancillaries': 'Auto Ancillary',
  'batteries': 'Auto Ancillary',
  'fasteners': 'Auto Ancillary',
  'tyres & allied': 'Auto Ancillary',

  // Automobile
  'automobile': 'Automobile',
  'automobiles': 'Automobile',

  // Building Materials
  'construction materials': 'Building Materials',
  'decoratives': 'Building Materials',
  'ceramics': 'Building Materials',
  'paints': 'Building Materials',
  'glass': 'Building Materials',
  'refractories': 'Building Materials',

  // Chemicals
  'chemicals': 'Chemicals',
  'chemical': 'Chemicals',
  'agrochemicals': 'Chemicals',
  'agro chemicals': 'Chemicals',
  'petrochemicals': 'Chemicals',
  'carbon black': 'Chemicals',
  'dyes & pigments': 'Chemicals',
  'plastic products': 'Chemicals',

  // Consumer Durables
  'consumer durables': 'Consumer Durables',
  'air conditioners': 'Consumer Durables',

  // Defence
  'defence': 'Defence',
  'aerospace & defence': 'Defence',
  'ship building': 'Defence',

  // Education & Training
  'education': 'Education & Training',
  'educational institutions': 'Education & Training',
  'it - education': 'Education & Training',

  // Energy
  'power': 'Energy',
  'power generation & distribution': 'Energy',
  'oil exploration': 'Energy',
  'refineries': 'Energy',
  'gases & fuels': 'Energy',
  'lubricants': 'Energy',

  // Engineering & Capital Goods
  'capital goods': 'Engineering & Capital Goods',
  'capital goods - electrical equipment': 'Engineering & Capital Goods',
  'capital goods-electrical equipment': 'Engineering & Capital Goods',
  'capital goods - non electrical equipment': 'Engineering & Capital Goods',
  'capital goods-non electrical equipment': 'Engineering & Capital Goods',
  'electric equipment': 'Engineering & Capital Goods',
  'electronics': 'Engineering & Capital Goods',
  'engineering': 'Engineering & Capital Goods',
  'bearings': 'Engineering & Capital Goods',
  'compressors': 'Engineering & Capital Goods',
  'castings, forgings & fasteners': 'Engineering & Capital Goods',
  'cable': 'Engineering & Capital Goods',
  'cables': 'Engineering & Capital Goods',
  'forgings': 'Engineering & Capital Goods',
  'welding equipment': 'Engineering & Capital Goods',

  // Fertilizers
  'fertilizers': 'Fertilizers',
  'fertilizer': 'Fertilizers',

  // Financial Services
  'financial services': 'Financial Services',
  'finance': 'Financial Services',
  'bank': 'Financial Services',
  'banks': 'Financial Services',
  'nbfc': 'Financial Services',
  'housing finance': 'Financial Services',
  'investment': 'Financial Services',
  'insurance': 'Financial Services',
  'stock broking': 'Financial Services',
  'stock/ commodity brokers': 'Financial Services',
  'ratings': 'Financial Services',

  // FMCG
  'fmcg': 'FMCG',
  'consumer food': 'FMCG',
  'household products': 'FMCG',
  'stationery': 'FMCG',
  'tobacco': 'FMCG',
  'alcoholic beverages': 'FMCG',
  'breweries': 'FMCG',
  'tea/coffee': 'FMCG',
  'sugar': 'FMCG',
  'solvent extraction': 'FMCG',

  // Healthcare
  'healthcare': 'Healthcare',
  'pharmaceuticals': 'Healthcare',
  'healthcare services': 'Healthcare',
  'medical equipment': 'Healthcare',

  // IT
  'it': 'IT',
  'it - software': 'IT',
  'it-software': 'IT',
  'it - hardware': 'IT',
  'it-hardware': 'IT',
  'bpo/ites': 'IT',

  // Logistics
  'logistics': 'Logistics',
  'courier services': 'Logistics',
  'shipping': 'Logistics',

  // Media & Entertainment
  'media & entertainment': 'Media & Entertainment',
  'film production': 'Media & Entertainment',
  'tv broadcasting': 'Media & Entertainment',
  'entertainment': 'Media & Entertainment',
  'printing and publishing': 'Media & Entertainment',

  // Metals
  'metal': 'Metals',
  'metals': 'Metals',
  'steel': 'Metals',
  'non ferrous metals': 'Metals',
  'castings': 'Metals',
  'steel & iron products': 'Metals',
  'aluminium products': 'Metals',
  'minerals': 'Metals',

  // Miscellaneous
  'miscellaneous': 'Miscellaneous',

  // Real Estate
  'real estate': 'Real Estate',
  'realty': 'Real Estate',
  'construction': 'Real Estate',

  // Retail
  'retail': 'Retail',
  'retailing': 'Retail',
  'footwear': 'Retail',
  'jewellery': 'Retail',
  'diamond, gems and jewellery': 'Retail',
  'e-commerce': 'Retail',
  'e-commerce/app based aggregator': 'Retail',

  // Telecom
  'telecom': 'Telecom',
  'telecommunication': 'Telecom',
  'telecom-service': 'Telecom',

  // Textiles
  'textile': 'Textiles',
  'textiles': 'Textiles',
  'leather': 'Textiles',

  // Tourism & Hospitality
  'tourism & hospitality': 'Tourism & Hospitality',
  'hotel': 'Tourism & Hospitality',
  'hotels & restaurants': 'Tourism & Hospitality',
  'travel services': 'Tourism & Hospitality',

  // Trading
  'trading': 'Trading',
};

/**
 * Curated manual overrides for objectively misclassified Upstox vendor tags.
 * Persisted with `source: 'manual'` so monthly Upstox sync never overwrites them.
 */
const MANUAL_SECTOR_OVERRIDES: Record<string, string> = {
  BLSE: 'Services',                      // Upstox tags as 'DVR' (invalid)
  HCG: 'Healthcare',                     // Upstox tags as 'Miscellaneous' (oncology hospitals)
  KMEW: 'Engineering & Capital Goods',   // Upstox tags as 'Miscellaneous' (marine engineering)
  PREMIERENE: 'Energy',                  // Upstox tags as 'Trading' (solar cell/module maker)
  HONASA: 'FMCG',                        // Upstox tags as 'Trading' (Mamaearth / personal care)
  POLICYBZR: 'Financial Services',       // Upstox tags as 'e-Commerce' (insurance marketplace)
};

function normalizeSector(rawSector: string): string {
  const trimmed = rawSector.trim();
  return UPSTOX_SECTOR_NORMALIZATION[trimmed.toLowerCase()] ?? trimmed;
}

export interface RefreshSectorOptions {
  maxRequests?: number;
  staleDays?: number;
  scope?: 'all' | 'portfolio';
  dryRun?: boolean;
}

export interface SectorComparisonRow {
  symbol: string;
  isin: string | null;
  exchange: string;
  oldSector: string | null;
  newRawSector: string | null;
  newSector: string | null;
  status: 'updated' | 'unchanged' | 'no_isin' | 'not_found' | 'error' | 'rate_limited';
}

export interface RefreshSectorResult {
  success: boolean;
  count: number;
  updated: number;
  skipped: number;
  remaining: number;
  pruned: number;
  legacyProtected: number;
  rateLimited: boolean;
  errors: string[];
  comparisons?: SectorComparisonRow[];
  error?: string;
}

interface TargetCandidate {
  symbol: string;
  isin: string | null;
  exchange: string;
  isPortfolio: boolean;
  existingSector: string | null;
  existingSource: string | null;
  existingUpdatedAt: Date | null;
}

/**
 * Refresh sector mappings from Upstox Company Fundamentals Profile API.
 * Uses stale-first chunking, Cloudflare-safe pacing, and a 429/1015 circuit breaker.
 * Cleanup of obsolete non-held rows runs ONLY as the last step after a clean full cycle.
 */
export async function refreshSectorMappings(
  options: RefreshSectorOptions = {}
): Promise<RefreshSectorResult> {
  const startTime = Date.now();
  const maxRequests = options.maxRequests ?? DEFAULT_MAX_REQUESTS;
  const staleDays = options.staleDays ?? DEFAULT_STALE_DAYS;
  const scope = options.scope ?? 'all';
  const dryRun = options.dryRun ?? false;

  try {
    sectorsLogger.info('='.repeat(60));
    sectorsLogger.info(
      `Starting Upstox sector refresh (scope=${scope}, maxRequests=${maxRequests}, staleDays=${staleDays}, dryRun=${dryRun})`
    );
    sectorsLogger.info('='.repeat(60));

    // 1. Load instrument master + DB metadata in parallel
    await ensureInstrumentMaster(true);

    const [
      allNseSymbols,
      txSymbolsRaw,
      symbolMappings,
      existingMappings,
      amfiRows,
    ] = await Promise.all([
      getAllSymbols(),
      prisma.transaction.findMany({
        select: { symbol: true },
        distinct: ['symbol'],
      }),
      prisma.symbolMapping.findMany({
        select: { oldSymbol: true, newSymbol: true },
      }),
      prisma.sectorMapping.findMany(),
      prisma.aMFIClassification.findMany({
        select: { symbol: true, isin: true },
        orderBy: { period: 'desc' },
      }),
    ]);

    const portfolioSymbols = new Set<string>();
    for (const row of txSymbolsRaw) {
      portfolioSymbols.add(row.symbol.toUpperCase().trim());
    }
    for (const m of symbolMappings) {
      portfolioSymbols.add(m.oldSymbol.toUpperCase().trim());
      portfolioSymbols.add(m.newSymbol.toUpperCase().trim());
    }

    const existingMap = new Map(existingMappings.map((m) => [m.symbol, m]));

    // Build fallback ISIN map from latest AMFI period
    const amfiIsinMap = new Map<string, string>();
    for (const row of amfiRows) {
      const sym = row.symbol.toUpperCase().trim();
      if (!amfiIsinMap.has(sym) && row.isin) {
        amfiIsinMap.set(sym, row.isin);
      }
    }

    // 2. Build universe of active equity symbols
    const activeEquitySymbols = new Set<string>();
    const universeSet = new Set<string>();

    for (const sym of portfolioSymbols) {
      universeSet.add(sym);
    }

    if (scope === 'all') {
      for (const rawSym of allNseSymbols) {
        const sym = rawSym.toUpperCase().trim();
        const inst = await getInstrumentData(sym, false);
        if (!inst || !EQUITY_TYPES.has(inst.instrumentType)) continue;
        if (!inst.isin || !inst.isin.startsWith('INE')) continue;
        activeEquitySymbols.add(sym);
        universeSet.add(sym);
      }
    } else {
      // Still compute activeEquitySymbols for metadata/cleanup awareness
      for (const rawSym of allNseSymbols) {
        const sym = rawSym.toUpperCase().trim();
        const inst = await getInstrumentData(sym, false);
        if (inst && EQUITY_TYPES.has(inst.instrumentType)) {
          activeEquitySymbols.add(sym);
        }
      }
    }

    // 3. Build stale-first candidate list (skip manual overrides)
    const staleCutoff = new Date(Date.now() - staleDays * 24 * 60 * 60 * 1000);
    const candidates: TargetCandidate[] = [];
    let skipped = 0;

    for (const symbol of universeSet) {
      const existing = existingMap.get(symbol);
      const isPortfolio = portfolioSymbols.has(symbol);

      // Protect manual overrides (both DB-tagged and curated list)
      if (existing?.source === 'manual' && !dryRun) {
        skipped++;
        continue;
      }

      if (MANUAL_SECTOR_OVERRIDES[symbol] && !dryRun && existing?.sector === MANUAL_SECTOR_OVERRIDES[symbol] && existing?.source === 'manual') {
        skipped++;
        continue;
      }

      // Skip fresh rows unless dry-run comparison on portfolio scope
      const isStaleOrMissing =
        !existing ||
        !existing.rawSector ||
        existing.source !== 'upstox' ||
        existing.updatedAt < staleCutoff;

      if (!(dryRun && isPortfolio) && !isStaleOrMissing) {
        continue;
      }

      const inst = await getInstrumentData(symbol, true);
      const isin =
        inst?.isin ||
        existing?.isin ||
        amfiIsinMap.get(symbol) ||
        null;
      const exchange = inst?.exchange || existing?.exchange || 'NSE';

      candidates.push({
        symbol,
        isin,
        exchange,
        isPortfolio,
        existingSector: existing?.sector ?? null,
        existingSource: existing?.source ?? null,
        existingUpdatedAt: existing?.updatedAt ?? null,
      });
    }

    // Sort priority: portfolio first, then missing/unmapped, then oldest updatedAt
    candidates.sort((a, b) => {
      if (a.isPortfolio !== b.isPortfolio) return a.isPortfolio ? -1 : 1;
      const aMissing = !a.existingSector || a.existingSource !== 'upstox';
      const bMissing = !b.existingSector || b.existingSource !== 'upstox';
      if (aMissing !== bMissing) return aMissing ? -1 : 1;
      const aTime = a.existingUpdatedAt ? a.existingUpdatedAt.getTime() : 0;
      const bTime = b.existingUpdatedAt ? b.existingUpdatedAt.getTime() : 0;
      return aTime - bTime;
    });

    const batch = candidates.slice(0, maxRequests);
    const remaining = Math.max(0, candidates.length - batch.length);

    sectorsLogger.info(
      `Candidates: ${candidates.length} total | Processing batch: ${batch.length} | Remaining after batch: ${remaining}`
    );

    // 4. Fetch from Upstox with Cloudflare-safe pacing + 429/1015 circuit breaker
    let aborted = false;
    const errors: string[] = [];
    const upserts: Array<{
      symbol: string;
      sector: string;
      rawSector: string;
      isin: string;
      exchange: string;
      source: string;
    }> = [];
    const comparisons: SectorComparisonRow[] = [];
    const notFoundSymbols: string[] = [];

    await withConcurrency(
      batch,
      async (candidate) => {
        if (aborted) return;

        if (!candidate.isin) {
          skipped++;
          if (dryRun) {
            comparisons.push({
              symbol: candidate.symbol,
              isin: null,
              exchange: candidate.exchange,
              oldSector: candidate.existingSector,
              newRawSector: null,
              newSector: null,
              status: 'no_isin',
            });
          }
          if (candidate.isPortfolio && candidate.existingSector) {
            notFoundSymbols.push(candidate.symbol);
          }
          return;
        }

        const res = await fetchCompanyProfileByISIN(candidate.isin);

        if (res.rateLimited) {
          aborted = true;
          errors.push(`Rate limited (${res.status}) at ${candidate.symbol} (${candidate.isin})`);
          if (dryRun) {
            comparisons.push({
              symbol: candidate.symbol,
              isin: candidate.isin,
              exchange: candidate.exchange,
              oldSector: candidate.existingSector,
              newRawSector: null,
              newSector: null,
              status: 'rate_limited',
            });
          }
          return;
        }

        if (!res.ok) {
          errors.push(`${candidate.symbol} (${candidate.isin}): HTTP ${res.status ?? 'error'}`);
          if (dryRun) {
            comparisons.push({
              symbol: candidate.symbol,
              isin: candidate.isin,
              exchange: candidate.exchange,
              oldSector: candidate.existingSector,
              newRawSector: null,
              newSector: null,
              status: 'error',
            });
          }
          return;
        }

        const rawSector = res.profile?.sector?.trim() || null;
        if (!rawSector) {
          skipped++;
          if (candidate.isPortfolio && candidate.existingSector) {
            notFoundSymbols.push(candidate.symbol);
          }
          if (dryRun) {
            comparisons.push({
              symbol: candidate.symbol,
              isin: candidate.isin,
              exchange: candidate.exchange,
              oldSector: candidate.existingSector,
              newRawSector: null,
              newSector: null,
              status: 'not_found',
            });
          }
          return;
        }

        const overrideSector = MANUAL_SECTOR_OVERRIDES[candidate.symbol];
        const normalizedSector = overrideSector ?? normalizeSector(rawSector);
        const source = overrideSector ? 'manual' : 'upstox';
        upserts.push({
          symbol: candidate.symbol,
          sector: normalizedSector,
          rawSector,
          isin: candidate.isin,
          exchange: candidate.exchange,
          source,
        });

        if (dryRun) {
          comparisons.push({
            symbol: candidate.symbol,
            isin: candidate.isin,
            exchange: candidate.exchange,
            oldSector: candidate.existingSector,
            newRawSector: rawSector,
            newSector: normalizedSector,
            status: candidate.existingSector === normalizedSector ? 'unchanged' : 'updated',
          });
        }
      },
      CONCURRENCY,
      STAGGER_MS,
      THROTTLE_MS
    );

    // 5. Persist via chunked Prisma transactions (no wipe before fetch!)
    let updated = 0;
    let legacyProtected = 0;
    let pruned = 0;

    if (!dryRun) {
      for (const chunk of chunkArray(upserts, UPSERT_CHUNK_SIZE)) {
        await Promise.all(
          chunk.map((item) =>
            prisma.sectorMapping.upsert({
              where: { symbol: item.symbol },
              create: {
                symbol: item.symbol,
                sector: item.sector,
                rawSector: item.rawSector,
                isin: item.isin,
                exchange: item.exchange,
                source: item.source,
              },
              update: {
                sector: item.sector,
                rawSector: item.rawSector,
                isin: item.isin,
                exchange: item.exchange,
                source: item.source,
              },
            })
          )
        );
        updated += chunk.length;
      }

      // Tag previously held / delisted / demerged stocks missing from Upstox as 'legacy'
      if (notFoundSymbols.length > 0) {
        for (const chunk of chunkArray(notFoundSymbols, 500)) {
          const res = await prisma.sectorMapping.updateMany({
            where: {
              symbol: { in: chunk },
              source: { not: 'manual' },
            },
            data: { source: 'legacy' },
          });
          legacyProtected += res.count;
        }
      }

      // 6. Last-step cleanup ONLY when full universe cycle completes cleanly
      if (scope === 'all' && !aborted && remaining === 0) {
        const obsoleteSymbols: string[] = [];
        const protectAsLegacy: string[] = [];

        for (const row of existingMappings) {
          if (row.source === 'manual' || row.source === 'legacy') continue;
          if (activeEquitySymbols.has(row.symbol)) continue;

          if (portfolioSymbols.has(row.symbol)) {
            protectAsLegacy.push(row.symbol);
          } else {
            obsoleteSymbols.push(row.symbol);
          }
        }

        if (protectAsLegacy.length > 0) {
          for (const chunk of chunkArray(protectAsLegacy, 500)) {
            const res = await prisma.sectorMapping.updateMany({
              where: { symbol: { in: chunk } },
              data: { source: 'legacy' },
            });
            legacyProtected += res.count;
          }
        }

        if (obsoleteSymbols.length > 0) {
          for (const chunk of chunkArray(obsoleteSymbols, 500)) {
            const res = await prisma.sectorMapping.deleteMany({
              where: {
                symbol: { in: chunk },
                source: 'upstox',
              },
            });
            pruned += res.count;
          }
          sectorsLogger.info(`Last-step cleanup pruned ${pruned} obsolete non-held mappings.`);
        }
      }

      try {
        (revalidateTag as (tag: string, profile?: string) => void)('portfolio-data', 'max');
      } catch {
        // Ignore when invoked outside Next.js request context (e.g. CLI scripts)
      }
    } else {
      updated = upserts.length;
    }

    const totalCount = await prisma.sectorMapping.count();
    const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);

    sectorsLogger.info('='.repeat(60));
    sectorsLogger.info(
      `REFRESH ${aborted ? 'PAUSED (RATE LIMITED)' : 'COMPLETE'} in ${totalTime}s | ` +
      `updated=${updated}, skipped=${skipped}, remaining=${remaining}, pruned=${pruned}, ` +
      `legacyProtected=${legacyProtected}, errors=${errors.length}`
    );
    sectorsLogger.info('='.repeat(60));

    return {
      success: true,
      count: totalCount,
      updated,
      skipped,
      remaining,
      pruned,
      legacyProtected,
      rateLimited: aborted,
      errors,
      ...(dryRun ? { comparisons } : {}),
    };
  } catch (error) {
    const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
    sectorsLogger.error(`REFRESH FAILED after ${totalTime}s:`, error);
    return {
      success: false,
      count: 0,
      updated: 0,
      skipped: 0,
      remaining: 0,
      pruned: 0,
      legacyProtected: 0,
      rateLimited: false,
      errors: [(error as Error).message],
      error: (error as Error).message,
    };
  }
}

/**
 * Get count of stored sector mappings
 */
export async function getSectorMappingCount(): Promise<number> {
  return prisma.sectorMapping.count();
}

/**
 * Initialize sector mappings if empty
 */
export async function initializeSectorsIfEmpty(): Promise<{ initialized: boolean; count: number }> {
  const count = await prisma.sectorMapping.count();

  if (count === 0) {
    sectorsLogger.info('No sector mappings found, initializing from Upstox...');
    const result = await refreshSectorMappings({ scope: 'portfolio' });
    return { initialized: true, count: result.count };
  }

  return { initialized: false, count };
}

/**
 * Get sector for a symbol
 */
export async function getSectorForSymbol(symbol: string): Promise<string | null> {
  const mapping = await prisma.sectorMapping.findFirst({
    where: { symbol: symbol.toUpperCase().trim() },
    select: { sector: true },
  });
  return mapping?.sector || null;
}

/**
 * Get all sector mappings as a Map
 */
export async function getSectorMap(): Promise<Map<string, string>> {
  const mappings = await prisma.sectorMapping.findMany();
  const map = new Map<string, string>();
  for (const m of mappings) {
    map.set(m.symbol, m.sector);
  }
  return map;
}
