import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import 'server-only';

import { prisma, chunkArray } from '@/lib/db';
import { PortfolioEngine } from '@/lib/portfolio-engine';
import { getSymbolResolver, getAMFICategoriesBatch } from '@/lib/amfi';
import { hasValidToken } from '@/lib/upstox-client';
import { getDashboardLedger } from './dashboard-ledger';
import { dashboardPrices, fetchPrices } from './dashboard-prices';
import { isMarketOpenAsync } from '@/lib/marketHours';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { getSpecialTradingDays } from '@/lib/upstox/market-info';
import { isPreOpenSession, isPreMarketClosed } from '@/lib/market-status-utils';
import { istDateParts, istDayOfWeek, todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
import type { MarketCapCategory, PeriodContributorsResponse } from '@/lib/types';
import {
  buildPeriodWindows,
  computePeriodContributorsFromData,
  createEmptyContributorsResponse,
  shiftYmd,
  txTypePriority,
  type ContributorMarketContext,
  type ResolvedTx,
} from './contributors-calc';

export interface MarketEndContext extends ContributorMarketContext {
  isPreOpen: boolean;
  usesLivePrices: boolean;
}

interface DateRangeYmd {
  start: string;
  end: string;
}

/** Merges overlapping or adjacent YYYY-MM-DD date intervals to minimize DB predicates. */
function mergeDateRanges(ranges: DateRangeYmd[]): DateRangeYmd[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start.localeCompare(b.start));
  const merged: DateRangeYmd[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    // Merge if overlapping or separated by <= 3 days
    if (curr.start <= shiftYmd(prev.end, 3)) {
      if (curr.end > prev.end) prev.end = curr.end;
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

async function marketAccess() {
  const [isMarketOpen, hasToken] = await Promise.all([
    isMarketOpenAsync().catch(() => false),
    hasValidToken().catch(() => false),
  ]);
  return { isMarketOpen, hasToken };
}

// The summary does not need the contributor calendar or history lookup.
export const dashboardMarketAccess = cache(unstable_cache(
  marketAccess, ['dashboard-market-access-v1'],
  { revalidate: 15, tags: ['portfolio-data', 'dashboard-stats'] },
));

const contributorContext = unstable_cache(
  (access: Awaited<ReturnType<typeof marketAccess>>, day: string) => resolveMarketEndContext(access, day),
  ['dashboard-market-context-v1'],
  { revalidate: 15, tags: ['portfolio-data', 'dashboard-stats'] },
);

export async function dashboardMarketContext() {
  return contributorContext(await dashboardMarketAccess(), todayISTYmd());
}

export async function resolveMarketEndContext(
  access?: Awaited<ReturnType<typeof marketAccess>>,
  day?: string,
): Promise<MarketEndContext> {
  const now = new Date();
  const todayYmd = day ?? todayISTYmd(now);
  const currentYear = istDateParts(now).year;
  const dow = istDayOfWeek(now);

  const [isHoliday, { isMarketOpen, hasToken }, specialDays, latestHistory] = await Promise.all([
    isTradingHoliday(now).catch(() => false),
    access ?? marketAccess(),
    getSpecialTradingDays(currentYear).catch(() => new Set<string>()),
    prisma.stockHistory.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    }),
  ]);

  const isWeekday = dow >= 1 && dow <= 5;
  const isTradingDayToday = specialDays.has(todayYmd) || (isWeekday && !isHoliday);
  const isPreOpen = isTradingDayToday && isPreOpenSession(now);
  const preMarketClosed = isPreMarketClosed(now);

  let marketStatus: 'OPEN' | 'PRE_OPEN' | 'CLOSED' = 'CLOSED';
  if (isMarketOpen) marketStatus = 'OPEN';
  else if (isPreOpen) marketStatus = 'PRE_OPEN';

  const latestHistoryYmd = latestHistory?.date
    ? latestHistory.date.toISOString().slice(0, 10)
    : todayYmd;
  const hasTodayHistory = latestHistoryYmd >= todayYmd;
  const usesLivePrices = hasToken && isTradingDayToday && !preMarketClosed;
  const effectiveEndYmd = usesLivePrices || hasTodayHistory ? todayYmd : latestHistoryYmd;

  return {
    todayYmd,
    effectiveEndYmd,
    isLive: isMarketOpen || isPreOpen,
    marketStatus,
    isPreOpen,
    usesLivePrices,
  };
}

/**
 * Computes pure mark-to-market per-stock P&L contributions for all 7 periods:
 * WTD, 7D (today + last 6 days when live), MTD, 30D, YTD, 1Y, and ALL.
 *
 * Performance: only fetches StockHistory in short windows around each period's
 * baseline cutoff, effectiveEndDate, and recent SPLIT/BONUS dates instead of
 * scanning 13+ months of daily candles across all symbols.
 */
export async function getPeriodContributors(
  preResolvedCtx?: MarketEndContext
): Promise<PeriodContributorsResponse> {
  const ctx = preResolvedCtx ?? (await resolveMarketEndContext());

  const { transactions: transactionsRaw, symbolMappings } = await getDashboardLedger();

  if (transactionsRaw.length === 0) {
    return createEmptyContributorsResponse(ctx);
  }

  const resolveSymbol = getSymbolResolver(symbolMappings);
  const transactions: ResolvedTx[] = transactionsRaw
    .map((tx) => ({
      date: tx.date,
      ymd: todayISTYmd(tx.date),
      symbol: resolveSymbol(tx.symbol),
      type: tx.type,
      quantity: tx.quantity,
      price: tx.price,
      splitRatio: tx.splitRatio,
      newSymbol: tx.newSymbol ? resolveSymbol(tx.newSymbol) : null,
    }))
    .sort((a, b) => a.ymd.localeCompare(b.ymd) || txTypePriority(a.type) - txTypePriority(b.type));

  const windows = buildPeriodWindows(ctx.todayYmd, ctx.effectiveEndYmd, transactions[0].ymd);
  const boundedStarts = windows
    .filter((w) => w.baselineCutoffYmd !== null)
    .map((w) => w.startYmd);
  const earliestStartYmd = boundedStarts.reduce((min, cur) => (cur < min ? cur : min), boundedStarts[0]);
  const historyLookbackYmd = shiftYmd(earliestStartYmd, -30);

  // Build compact date windows around each baseline cutoff + effectiveEndYmd
  const rawDateWindows: DateRangeYmd[] = windows
    .filter((w) => w.baselineCutoffYmd !== null)
    .map((w) => ({
      start: shiftYmd(w.baselineCutoffYmd!, -21),
      end: w.baselineCutoffYmd!,
    }));
  rawDateWindows.push({
    start: shiftYmd(ctx.effectiveEndYmd, -14),
    end: ctx.effectiveEndYmd,
  });

  // Include -21/+14 days around recent SPLIT/BONUS events to detect ex-date step drops vs split-adjusted series
  for (const tx of transactions) {
    if (
      (tx.type === 'SPLIT' || tx.type === 'BONUS') &&
      tx.ymd >= historyLookbackYmd &&
      tx.ymd <= ctx.effectiveEndYmd
    ) {
      rawDateWindows.push({
        start: shiftYmd(tx.ymd, -21),
        end: shiftYmd(tx.ymd, 14) > ctx.effectiveEndYmd ? ctx.effectiveEndYmd : shiftYmd(tx.ymd, 14),
      });
    }
  }

  const mergedWindows = mergeDateRanges(rawDateWindows);
  const dateOrPredicates = mergedWindows.map((r) => ({
    date: {
      gte: utcMidnightOfISTDate(r.start),
      lte: utcMidnightOfISTDate(r.end),
    },
  }));

  // Single quick engine pass to identify active end symbols + symbols ever held/traded
  const quickEngine = new PortfolioEngine();
  const allCanonicalSymbols = new Set<string>();
  for (const tx of transactions) {
    allCanonicalSymbols.add(tx.symbol);
    if (tx.newSymbol) allCanonicalSymbols.add(tx.newSymbol);
    if (tx.ymd > ctx.effectiveEndYmd) continue;
    if (tx.type === 'SYMBOL_CHANGE' && (!tx.newSymbol || tx.symbol === tx.newSymbol)) continue;
    quickEngine.processTransaction({
      symbol: tx.symbol,
      type: tx.type,
      quantity: tx.quantity,
      price: tx.price,
      date: tx.date,
      splitRatio: tx.splitRatio,
      newSymbol: tx.newSymbol,
    });
  }

  const activeSymbols: string[] = [];
  for (const [sym, h] of quickEngine.holdings.entries()) {
    if (h.qty > 0.001) activeSymbols.push(sym);
  }

  const querySymbols = new Set<string>(allCanonicalSymbols);
  for (const m of symbolMappings) {
    const oldSym = m.oldSymbol.toUpperCase().trim();
    const newSym = m.newSymbol.toUpperCase().trim();
    if (allCanonicalSymbols.has(oldSym) || allCanonicalSymbols.has(newSym)) {
      querySymbols.add(oldSym);
      querySymbols.add(newSym);
    }
  }

  const symbolChunks = chunkArray(Array.from(querySymbols));
  const endDateObj = utcMidnightOfISTDate(ctx.effectiveEndYmd);

  // Reports without dashboard context keep their direct, uncached quote lookup.
  const prices = preResolvedCtx ? dashboardPrices : fetchPrices;
  const [stockHistoryArrays, livePriceMap, amfiMap] = await Promise.all([
    Promise.all(
      symbolChunks.map((chunk) =>
        prisma.stockHistory.findMany({
          where: {
            symbol: { in: chunk },
            OR: dateOrPredicates,
          },
          select: { date: true, symbol: true, close: true },
        })
      )
    ),
    ctx.usesLivePrices
      ? prices(activeSymbols, ctx.isPreOpen).then(rows => new Map(rows))
      : Promise.resolve(new Map<string, number>()),
    getAMFICategoriesBatch(Array.from(allCanonicalSymbols)).catch(() => new Map<string, MarketCapCategory>()),
  ]);
  const stockHistory = stockHistoryArrays.flat();

  // Fallback for any symbol without StockHistory in the sampled windows (e.g. long-suspended/delisted)
  const symbolsWithSampledHistory = new Set(stockHistory.map((h) => h.symbol));
  const missingSymbols = Array.from(querySymbols).filter(
    (s) => !symbolsWithSampledHistory.has(s)
  );

  const fallbackPriceMap = new Map<string, number>();
  if (missingSymbols.length > 0) {
    const missingChunks = chunkArray(missingSymbols);
    const latestDatesArrays = await Promise.all(
      missingChunks.map((chunk) =>
        prisma.stockHistory.groupBy({
          by: ['symbol'],
          where: { symbol: { in: chunk }, date: { lte: endDateObj } },
          _max: { date: true },
        })
      )
    );
    const orConditions = latestDatesArrays
      .flat()
      .filter((ld) => ld._max.date !== null)
      .map((ld) => ({ symbol: ld.symbol, date: ld._max.date! }));

    if (orConditions.length > 0) {
      const orChunks = chunkArray(orConditions);
      const fallbackRowsArrays = await Promise.all(
        orChunks.map((chunk) =>
          prisma.stockHistory.findMany({
            where: { OR: chunk },
            select: { symbol: true, close: true },
          })
        )
      );
      for (const row of fallbackRowsArrays.flat()) {
        fallbackPriceMap.set(row.symbol, row.close);
      }
    }
  }

  return computePeriodContributorsFromData({
    ctx,
    transactions,
    symbolMappings,
    stockHistory,
    fallbackPriceMap,
    livePriceMap,
    sectorMap: new Map<string, string>(),
    amfiMap,
    historyLookbackYmd,
  });
}
