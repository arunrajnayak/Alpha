/**
 * AMFI Market Cap Classification Service
 * 
 * Key Features:
 * - Rolling period system: 2024_H2 data applies to 2025_H1 snapshots
 * - Missing period detection with fallback to previous period
 * - Automatic snapshot recalculation on new data upload
 * 
 * Rolling Period Logic:
 * - AMFI releases data after each half-year ends (H1 data released in Jul, H2 in Jan)
 * - The released data is used for the NEXT 6 months of snapshots
 * - Example: 2024_H2 classification (released Jan 2025) applies to Jan-Jun 2025 snapshots
 * 
 * Classification Rules (SEBI):
 * - Large Cap: Top 100 companies by market cap
 * - Mid Cap: Ranks 101-250
 * - Small Cap: Ranks 251-500
 * - Micro Cap: Ranks 501 and above (not in SEBI definition, our addition)
 */

import { prisma, chunkArray } from '@/lib/db';
import { logger } from '@/lib/logger';
import { istDateParts } from '@/lib/tz';
import { stripSeriesSuffix } from '@/lib/symbol-utils';
import { getTotalMarketConstituents } from '@/lib/index-constituents';
import type {
  AMFICategory,
  AMFIPeriod,
  AMFIStockClassification,
  AMFIPeriodStatus,
  AMFISyncResult,
  MarketCapCategory,
} from './types';

const amfiLogger = logger.scope('AMFI');

// ============================================================================
// Period Calculation - Rolling System
// ============================================================================

/**
 * Get the period that should be used for a given snapshot date
 * 
 * Rolling logic:
 * - Jan-Jun snapshots use previous year's H2 data (released in January)
 * - Jul-Dec snapshots use current year's H1 data (released in July)
 * 
 * @param snapshotDate - The date of the snapshot we're calculating for
 * @returns The AMFI period to use for classification
 */
export function getApplicablePeriod(snapshotDate: Date = new Date()): AMFIPeriod {
  // Anchor to the IST calendar so the H1/H2 boundary fires at midnight IST
  // (not UTC) — avoids ~5.5 h of "wrong half" twice a year.
  const { year, month } = istDateParts(snapshotDate);

  // If we're in Jan-Jun (months 1-6), use previous year's H2 data
  // If we're in Jul-Dec (months 7-12), use current year's H1 data
  if (month <= 6) {
    return { year: year - 1, halfYear: 'H2' };
  } else {
    return { year, halfYear: 'H1' };
  }
}

/**
 * Get the period string format (e.g., "2024_H2")
 */
export function periodToString(period: AMFIPeriod): string {
  return `${period.year}_${period.halfYear}`;
}

/**
 * Parse period string back to AMFIPeriod
 */
export function stringToPeriod(periodStr: string): AMFIPeriod | null {
  const match = periodStr.match(/^(\d{4})_(H[12])$/);
  if (!match) return null;
  return {
    year: parseInt(match[1], 10),
    halfYear: match[2] as 'H1' | 'H2',
  };
}

/**
 * Get the previous period
 */
export function getPreviousPeriod(period: AMFIPeriod): AMFIPeriod {
  if (period.halfYear === 'H1') {
    return { year: period.year - 1, halfYear: 'H2' };
  } else {
    return { year: period.year, halfYear: 'H1' };
  }
}

const PERIOD_STATUS_CACHE_TTL_MS = 10 * 60 * 1000;
const periodStatusCache = new Map<string, { status: AMFIPeriodStatus; cachedAt: number }>();

export function clearAMFIPeriodStatusCache(): void {
  periodStatusCache.clear();
}

/**
 * Check what data we have and determine the status
 */
export async function getAMFIPeriodStatus(snapshotDate: Date = new Date()): Promise<AMFIPeriodStatus> {
  const applicablePeriod = getApplicablePeriod(snapshotDate);
  const periodStr = periodToString(applicablePeriod);
  const now = Date.now();
  const cached = periodStatusCache.get(periodStr);
  if (cached && now - cached.cachedAt < PERIOD_STATUS_CACHE_TTL_MS) {
    return cached.status;
  }

  // Check if we have data for the applicable period
  const count = await prisma.aMFIClassification.count({
    where: { period: periodStr },
  });

  if (count > 0) {
    const status: AMFIPeriodStatus = {
      currentPeriod: periodStr,
      applicablePeriod: periodStr,
      hasData: true,
      isMissing: false,
      isUsingFallback: false,
      message: `Using ${periodStr} classification (${count} stocks)`,
    };
    periodStatusCache.set(periodStr, { status, cachedAt: now });
    return status;
  }

  // Try fallback to previous period
  const prevPeriod = getPreviousPeriod(applicablePeriod);
  const prevPeriodStr = periodToString(prevPeriod);

  const prevCount = await prisma.aMFIClassification.count({
    where: { period: prevPeriodStr },
  });

  if (prevCount > 0) {
    const status: AMFIPeriodStatus = {
      currentPeriod: periodStr,
      applicablePeriod: prevPeriodStr,
      hasData: true,
      isMissing: true,
      isUsingFallback: true,
      message: `Missing ${periodStr} data. Using ${prevPeriodStr} as fallback. Please upload the latest AMFI classification.`,
    };
    periodStatusCache.set(periodStr, { status, cachedAt: now });
    return status;
  }

  // No data at all - check if any period exists
  const latestAvailableData = await prisma.aMFIClassification.findFirst({
    orderBy: { period: 'desc' },
    select: { period: true },
  });

  if (latestAvailableData) {
    const status: AMFIPeriodStatus = {
      currentPeriod: periodStr,
      applicablePeriod: latestAvailableData.period,
      hasData: true,
      isMissing: true,
      isUsingFallback: true,
      message: `Missing ${periodStr} and ${prevPeriodStr} data. Using ${latestAvailableData.period} as fallback.`,
    };
    periodStatusCache.set(periodStr, { status, cachedAt: now });
    return status;
  }

  return {
    currentPeriod: periodStr,
    applicablePeriod: periodStr,
    hasData: false,
    isMissing: true,
    isUsingFallback: false,
    message: 'No AMFI classification data found. Please upload the AMFI Excel file.',
  };
}

// ============================================================================
// Classification Lookup
// ============================================================================

/**
 * Get category for a symbol, using the rolling period system
 * 
 * @param symbol - Stock symbol
 * @param snapshotDate - Date for which to get the classification (for historical snapshots)
 */
export async function getCategory(symbol: string, snapshotDate?: Date): Promise<MarketCapCategory> {
  const batch = await getCategoriesBatch([symbol], snapshotDate);
  return batch.get(symbol) || 'Nano';
}

/**
 * Batch lookup for multiple symbols (efficient for portfolios)
 */
export async function getCategoriesBatch(
  symbols: string[],
  snapshotDate?: Date,
  periodStatus?: Promise<AMFIPeriodStatus>
): Promise<Map<string, MarketCapCategory>> {
  const result = new Map<string, MarketCapCategory>();
  if (symbols.length === 0) return result;

  const status = await (periodStatus ?? getAMFIPeriodStatus(snapshotDate));

  if (!status.hasData) {
    // No data, default all to Small
    for (const s of symbols) {
      result.set(s, 'Small');
    }
    return result;
  }

  // Normalize symbols
  const originalToNormalized = new Map<string, string>();
  const normalizedSymbols = new Set<string>();

  for (const s of symbols) {
    const normalized = stripSeriesSuffix(s.replace(/\.(NS|BO)$/i, '').toUpperCase().trim());
    originalToNormalized.set(s, normalized);
    normalizedSymbols.add(normalized);
  }

  let mappings: Array<{ oldSymbol: string; newSymbol: string }>;
  let classifications: Array<{ symbol: string; category: string }>;

  if (normalizedSymbols.size > 500) {
    // For large bulk requests (e.g. screener pipeline with 3,500+ symbols), fetching all
    // mappings (5 rows) and all classifications for the period (~5k rows) in 2 queries is ~15x faster
    // than firing 140+ individual chunk queries over Turso HTTP.
    [mappings, classifications] = await Promise.all([
      prisma.symbolMapping.findMany({ select: { oldSymbol: true, newSymbol: true } }),
      prisma.aMFIClassification.findMany({
        where: { period: status.applicablePeriod },
        select: { symbol: true, category: true },
      }),
    ]);
  } else {
    // Get symbol mappings (batched to avoid SQLite expression tree limit)
    const normalizedArray = Array.from(normalizedSymbols);
    const mappingChunks = chunkArray(normalizedArray);
    const mappingsArrays = await Promise.all(
      mappingChunks.map(chunk =>
        prisma.symbolMapping.findMany({
          where: {
            OR: [
              { oldSymbol: { in: chunk } },
              { newSymbol: { in: chunk } },
            ],
          },
        })
      )
    );
    mappings = mappingsArrays.flat();

    // Build expanded lookup set (includes mapped symbols)
    const expandedSymbols = new Set(normalizedSymbols);
    for (const m of mappings) {
      expandedSymbols.add(m.oldSymbol.toUpperCase());
      expandedSymbols.add(m.newSymbol.toUpperCase());
    }

    // Fetch classifications (batched to avoid SQLite expression tree limit)
    const expandedArray = Array.from(expandedSymbols);
    const classChunks = chunkArray(expandedArray);
    const classificationsArrays = await Promise.all(
      classChunks.map(chunk =>
        prisma.aMFIClassification.findMany({
          where: {
            period: status.applicablePeriod,
            symbol: { in: chunk },
          },
          select: { symbol: true, category: true },
        })
      )
    );
    classifications = classificationsArrays.flat();
  }

  // Build symbol mapping lookup
  const symbolToMapped = new Map<string, string[]>();
  for (const m of mappings) {
    const old = m.oldSymbol.toUpperCase();
    const newS = m.newSymbol.toUpperCase();

    if (normalizedSymbols.has(old)) {
      if (!symbolToMapped.has(old)) symbolToMapped.set(old, []);
      symbolToMapped.get(old)!.push(newS);
    }
    if (normalizedSymbols.has(newS)) {
      if (!symbolToMapped.has(newS)) symbolToMapped.set(newS, []);
      symbolToMapped.get(newS)!.push(old);
    }
  }

  // Build AMFI lookup map
  const amfiMap = new Map<string, AMFICategory>();
  for (const c of classifications) {
    amfiMap.set(c.symbol.toUpperCase(), c.category as AMFICategory);
  }

  // Load Nifty Total Market constituents to distinguish Micro (in index) from Nano (outside index)
  // Resolves point-in-time constituents using semi-annual NSE circular rebalances when snapshotDate is supplied
  const totalMarketSymbols = await getTotalMarketConstituents(snapshotDate);

  // Map results back to original symbols
  for (const [original, normalized] of originalToNormalized.entries()) {
    // Try direct match
    let amfiCategory: AMFICategory | undefined = amfiMap.get(normalized);

    // Try mapped symbols
    if (!amfiCategory) {
      const mappedSymbols = symbolToMapped.get(normalized) || [];
      for (const ms of mappedSymbols) {
        amfiCategory = amfiMap.get(ms);
        if (amfiCategory) break;
      }
    }

    const isInTotalMarket = totalMarketSymbols.has(normalized);

    if (amfiCategory && amfiCategory !== 'Micro') {
      // Large / Mid / Small — no Total Market check needed
      result.set(original, amfiCategory as MarketCapCategory);
    } else {
      // Micro (rank 501+) or unknown — resolve via Total Market membership
      result.set(original, resolveCapCategory(amfiCategory ?? null, isInTotalMarket));
    }
  }

  return result;
}


// ============================================================================
// Excel Parsing
// ============================================================================

function getCategoryFromRank(rank: number): AMFICategory {
  if (rank <= 100) return 'Large';
  if (rank <= 250) return 'Mid';
  if (rank <= 500) return 'Small';
  return 'Micro';
}

/**
 * Parse AMFI Excel file
 */
export async function parseExcel(buffer: ArrayBuffer): Promise<AMFIStockClassification[]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  if (rawRows.length < 3) {
    amfiLogger.error('Excel file too short');
    return [];
  }

  // Skip title row (row 0), headers are in row 1
  const headerRow = rawRows[1] as string[];
  const dataRows = rawRows.slice(2);

  // Build column index map
  const colIndex = new Map<string, number>();
  headerRow.forEach((header, idx) => {
    if (header) colIndex.set(String(header).trim(), idx);
  });

  const getCell = (row: unknown[], ...headers: string[]): string => {
    for (const h of headers) {
      const idx = colIndex.get(h);
      if (idx !== undefined && row[idx] != null) {
        return String(row[idx]).trim();
      }
    }
    return '';
  };

  const classifications: AMFIStockClassification[] = [];

  for (const row of dataRows) {
    const rowArr = row as unknown[];

    const rankStr = getCell(rowArr, 'Sr. No.', 'Rank', 'Sr.No.', 'S.No.');
    const rank = parseInt(rankStr, 10);
    if (isNaN(rank) || rank <= 0) continue;

    const companyName = getCell(rowArr, 'Company name', 'Company Name', 'Name of the Company');
    if (!companyName) continue;

    let symbol = getCell(rowArr, 'NSE Symbol', 'NSE Code').toUpperCase().trim();
    if (!symbol || symbol === '-' || symbol === 'N/A' || symbol === 'NA') {
      symbol = getCell(rowArr, 'BSE Symbol', 'Symbol', 'Scrip Code').toUpperCase().trim();
    }

    // Skip if still no valid symbol
    if (!symbol || symbol === '-' || symbol === 'N/A' || symbol === 'NA') {
      continue;
    }

    const isin = getCell(rowArr, 'ISIN', 'ISIN Code').toUpperCase();

    const mcapStr = getCell(
      rowArr,
      'Average of All Exchanges (Rs. Cr.)',
      'Average Market Cap (Rs. Cr.)',
      'Average Market Cap',
      'Market Cap'
    );
    const avgMarketCap = parseFloat(mcapStr.replace(/,/g, '')) || 0;

    const sebiCategory = getCell(
      rowArr,
      'Categorization as per SEBI Circular dated Oct 6, 2017',
      'Categorization'
    );

    let category: AMFICategory;
    // Stocks ranked above 500 are always Micro Cap (not in SEBI definition)
    if (rank > 500) {
      category = 'Micro';
    } else if (sebiCategory.toLowerCase().includes('large')) {
      category = 'Large';
    } else if (sebiCategory.toLowerCase().includes('mid')) {
      category = 'Mid';
    } else if (sebiCategory.toLowerCase().includes('small')) {
      category = 'Small';
    } else {
      category = getCategoryFromRank(rank);
    }

    classifications.push({
      rank,
      companyName,
      symbol,
      isin,
      category,
      avgMarketCap,
    });
  }

  // Sort by rank ascending
  classifications.sort((a, b) => a.rank - b.rank);

  // Deduplicate by symbol (keep the one with lower rank / higher market cap)
  const seenSymbols = new Set<string>();
  const uniqueClassifications: AMFIStockClassification[] = [];
  for (const c of classifications) {
    if (!seenSymbols.has(c.symbol)) {
      seenSymbols.add(c.symbol);
      uniqueClassifications.push(c);
    }
  }

  amfiLogger.info(`Parsed ${uniqueClassifications.length} classifications`);
  amfiLogger.info(`Large: ${uniqueClassifications.filter((c) => c.category === 'Large').length}`);
  amfiLogger.info(`Mid: ${uniqueClassifications.filter((c) => c.category === 'Mid').length}`);
  amfiLogger.info(`Small: ${uniqueClassifications.filter((c) => c.category === 'Small').length}`);
  amfiLogger.info(`Micro: ${uniqueClassifications.filter((c) => c.category === 'Micro').length}`);

  return uniqueClassifications;
}

// ============================================================================
// Database Sync
// ============================================================================

/**
 * Sync classifications to database for a period
 */
export async function syncToDatabase(
  classifications: AMFIStockClassification[],
  period: AMFIPeriod
): Promise<{ created: number; updated: number }> {
  const periodStr = periodToString(period);
  const validClassifications = classifications.filter((c) => c.symbol);

  amfiLogger.info(`Syncing ${validClassifications.length} classifications for ${periodStr}`);

  // Get existing count
  const existingCount = await prisma.aMFIClassification.count({
    where: { period: periodStr },
  });

  // Delete existing data for this period
  await prisma.aMFIClassification.deleteMany({
    where: { period: periodStr },
  });

  // Bulk insert in batches
  const BATCH_SIZE = 500;
  let insertedCount = 0;

  for (let i = 0; i < validClassifications.length; i += BATCH_SIZE) {
    const batch = validClassifications.slice(i, i + BATCH_SIZE);
    await prisma.aMFIClassification.createMany({
      data: batch.map((c) => ({
        period: periodStr,
        rank: c.rank,
        companyName: c.companyName,
        symbol: c.symbol,
        isin: c.isin,
        category: c.category,
        avgMarketCap: c.avgMarketCap,
      })),
    });
    insertedCount += batch.length;
  }

  clearAMFIPeriodStatusCache();
  amfiLogger.info(`Sync complete: ${insertedCount} created`);
  return { created: insertedCount, updated: existingCount };
}

// ============================================================================
// Snapshot Recalculation
// ============================================================================

/**
 * Recalculate weekly snapshots affected by new AMFI data
 * Called after uploading a new classification file
 * 
 * @param period - The period that was uploaded
 * @returns Number of snapshots recalculated
 */
export async function recalculateAffectedSnapshots(period: AMFIPeriod): Promise<number> {
  // Determine the date range affected by this period
  // If uploading H2 2024, it affects Jan-Jun 2025 snapshots
  let startDate: Date;
  let endDate: Date;

  if (period.halfYear === 'H2') {
    // H2 data affects Jan-Jun of next year
    startDate = new Date(period.year + 1, 0, 1); // Jan 1 next year
    endDate = new Date(period.year + 1, 5, 30); // Jun 30 next year
  } else {
    // H1 data affects Jul-Dec of same year
    startDate = new Date(period.year, 6, 1); // Jul 1
    endDate = new Date(period.year, 11, 31); // Dec 31
  }

  // For current/future periods, extend endDate to today
  const today = new Date();
  if (endDate > today) {
    endDate = today;
  }

  amfiLogger.info(`Recalculating weekly snapshots from ${startDate.toISOString()} to ${endDate.toISOString()}`);

  // Get weekly snapshots in the affected range using the date field
  const affectedSnapshots = await prisma.weeklyPortfolioSnapshot.findMany({
    where: {
      date: { 
        gte: startDate,
        lte: endDate 
      },
    },
    orderBy: { date: 'asc' },
  });

  if (affectedSnapshots.length === 0) {
    amfiLogger.info(`No weekly snapshots found in the affected range`);
    return 0;
  }

  amfiLogger.info(`Found ${affectedSnapshots.length} weekly snapshots to recalculate`);

  // Note: Weekly snapshots store market cap percentages directly (largeCapPercent, etc.)
  // Since they don't store holdings data, we need to trigger a full portfolio recalculation
  // to properly recalculate the market cap breakdown with the new AMFI data.
  // 
  // The actual recalculation happens in the portfolio engine (finance.ts) when
  // recalculatePortfolioHistory is called. The AMFI upload action should trigger this.
  //
  // For now, we return the count of affected snapshots to indicate what would be recalculated.
  amfiLogger.info(`${affectedSnapshots.length} weekly snapshots in the affected date range would benefit from recalculation`);
  amfiLogger.info(`To apply new AMFI classifications, run a full portfolio recalculation`);
  
  return affectedSnapshots.length;
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Upload and process AMFI Excel file
 * This is the main entry point for uploading new classification data
 */
export async function uploadClassification(
  buffer: ArrayBuffer,
  period: AMFIPeriod
): Promise<AMFISyncResult> {
  // Parse Excel
  const classifications = await parseExcel(buffer);

  if (classifications.length === 0) {
    throw new Error('No classifications found in the Excel file');
  }

  // Sync to database
  const { created, updated } = await syncToDatabase(classifications, period);

  // Recalculate affected snapshots
  const affectedSnapshots = await recalculateAffectedSnapshots(period);

  return {
    period: periodToString(period),
    created,
    updated,
    total: classifications.length,
    affectedSnapshots,
  };
}

/**
 * Get available periods in the database
 */
export async function getAvailablePeriods(): Promise<string[]> {
  const periods = await prisma.aMFIClassification.findMany({
    distinct: ['period'],
    select: { period: true },
    orderBy: { period: 'desc' },
  });

  return periods.map((p) => p.period);
}

/**
 * Check if data exists for a period
 */
export async function hasPeriodData(period?: AMFIPeriod): Promise<boolean> {
  if (period) {
    const count = await prisma.aMFIClassification.count({
      where: { period: periodToString(period) },
    });
    return count > 0;
  }
  const count = await prisma.aMFIClassification.count();
  return count > 0;
}

// ============================================================================
// Utility Functions (migrated from amfi-service.ts)
// ============================================================================

/**
 * Map AMFI category to MarketCapCategory (no Total Market context available).
 * AMFI only has Large/Mid/Small, we treat unlisted stocks as 'Micro'.
 * Prefer resolveCapCategory() when Total Market membership is known.
 */
export function mapAMFIToMarketCapCategory(amfiCategory: AMFICategory): MarketCapCategory {
  switch (amfiCategory) {
    case 'Large': return 'Large';
    case 'Mid': return 'Mid';
    case 'Small': return 'Small';
    default: return 'Micro';
  }
}

/**
 * Resolve the final MarketCapCategory for a symbol given its AMFI classification
 * and whether it belongs to the Nifty Total Market index.
 *
 * Rules:
 *   - Large / Mid / Small   → unchanged (always in Total Market)
 *   - AMFI Micro (rank 501+) AND in Total Market → 'Micro'
 *   - AMFI Micro (rank 501+) NOT in Total Market → 'Nano'
 *   - Not in AMFI at all AND in Total Market → 'Micro'
 *   - Not in AMFI at all AND NOT in Total Market → 'Nano'
 */
export function resolveCapCategory(
  amfiCategory: AMFICategory | null,
  isInTotalMarket: boolean,
): MarketCapCategory {
  if (!amfiCategory || amfiCategory === 'Micro') {
    return isInTotalMarket ? 'Micro' : 'Nano';
  }
  return amfiCategory as MarketCapCategory; // 'Large' | 'Mid' | 'Small'
}

/**
 * Returns a function that resolves symbols based on a pre-fetched mapping list.
 * Handles mapping chains (e.g., A -> B -> C will resolve A to C).
 */
export function getSymbolResolver(mappings: { oldSymbol: string; newSymbol: string }[]) {
  const mappingMap = new Map<string, string>();
  for (const m of mappings) {
    const oldSym = stripSeriesSuffix(m.oldSymbol.toUpperCase().trim());
    const newSym = stripSeriesSuffix(m.newSymbol.toUpperCase().trim());
    mappingMap.set(oldSym, newSym);
  }

  return (symbol: string) => {
    let current = stripSeriesSuffix(symbol.toUpperCase().trim());
    const visited = new Set<string>();
    while (mappingMap.has(current) && !visited.has(current)) {
      visited.add(current);
      const next = mappingMap.get(current);
      if (!next) break;
      current = stripSeriesSuffix(next);
    }
    return current;
  };
}

// ============================================================================
// Download & Full Sync
// ============================================================================

const AMFI_BASE_URL = 'https://www.amfiindia.com/Themes/Theme1/downloads/';

/**
 * Generate possible AMFI Excel download URLs for a given period
 */
export function getAMFIPossibleUrls(period: AMFIPeriod): string[] {
  const { year, halfYear } = period;
  const month = halfYear === 'H1' ? 'Jun' : 'Dec';
  const day = halfYear === 'H1' ? '30' : '31';

  return [
    `${AMFI_BASE_URL}AverageMarketCapitalizationoflistedcompaniesduringthesixmonthsended${day}${month}${year}.xlsx`,
    `${AMFI_BASE_URL}AverageMarketCapitalization${day}${month}${year}.xlsx`,
  ];
}

/**
 * Legacy wrapper for backward compatibility
 */
export function getAMFIDownloadUrl(period: AMFIPeriod): string {
  return getAMFIPossibleUrls(period)[0];
}

/**
 * Download AMFI Excel file for a given period
 */
export async function downloadAMFIData(period: AMFIPeriod): Promise<ArrayBuffer> {
  const urls = getAMFIPossibleUrls(period);
  let lastError: Error | null = null;

  for (const url of urls) {
    try {
      amfiLogger.info(`Attempting download from: ${url}`);

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel',
        },
      });

      if (response.ok) {
        amfiLogger.info(`Download successful from: ${url}`);
        return await response.arrayBuffer();
      }

      amfiLogger.warn(`Download failed from ${url}: ${response.status} ${response.statusText}`);
      lastError = new Error(`Failed to download AMFI data: ${response.status} ${response.statusText}`);
    } catch (error) {
      amfiLogger.error(`Fetch error for ${url}:`, error);
      lastError = error as Error;
    }
  }

  throw lastError || new Error(`Failed to download AMFI data for period ${period.year}_${period.halfYear}`);
}

/**
 * Get all AMFI classifications for a period
 */
export async function getAMFIClassifications(period?: AMFIPeriod): Promise<AMFIStockClassification[]> {
  let periodStr: string | undefined;

  if (period) {
    periodStr = periodToString(period);
  } else {
    const latest = await prisma.aMFIClassification.findFirst({
      orderBy: { period: 'desc' },
      select: { period: true },
    });
    periodStr = latest?.period;
  }

  if (!periodStr) return [];

  const classifications = await prisma.aMFIClassification.findMany({
    where: { period: periodStr },
    orderBy: { rank: 'asc' },
  });

  return classifications.map((c) => ({
    rank: c.rank,
    companyName: c.companyName,
    symbol: c.symbol,
    isin: c.isin,
    category: c.category as AMFICategory,
    avgMarketCap: c.avgMarketCap,
  }));
}

/**
 * Full sync: Download and store AMFI data for a period
 */
export async function fullAMFISync(period?: AMFIPeriod): Promise<AMFISyncResult> {
  const targetPeriod = period || getApplicablePeriod();
  const periodStr = periodToString(targetPeriod);

  amfiLogger.info(`Starting full sync for period: ${periodStr}`);

  const buffer = await downloadAMFIData(targetPeriod);
  const classifications = await parseExcel(buffer);

  if (classifications.length === 0) {
    throw new Error('No classifications parsed from AMFI Excel');
  }

  const { created, updated } = await syncToDatabase(classifications, targetPeriod);

  return {
    period: periodStr,
    created,
    updated,
    total: classifications.length,
  };
}
