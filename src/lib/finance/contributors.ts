import 'server-only';

import { prisma, chunkArray } from '@/lib/db';
import { PortfolioEngine } from '@/lib/portfolio-engine';
import { getSymbolResolver, getAMFICategoriesBatch } from '@/lib/amfi';
import { getInstrumentKeys } from '@/lib/instrument-service';
import { getLiveQuoteV3, hasValidToken } from '@/lib/upstox-client';
import { getFullQuotes } from '@/lib/upstox/client';
import { isMarketOpenAsync } from '@/lib/marketHours';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { getSpecialTradingDays } from '@/lib/upstox/market-info';
import { isPreOpenSession, isPreMarketClosed } from '@/lib/market-status-utils';
import { istDateParts, istDayOfWeek, todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
import { financeLogger } from '@/lib/logger';
import type { MarketCapCategory, PeriodContributorsResponse } from '@/lib/types';
import {
  buildPeriodWindows,
  computePeriodContributorsFromData,
  createEmptyContributorsResponse,
  shiftYmd,
  type ContributorMarketContext,
  type ResolvedTx,
} from './contributors-calc';

interface MarketEndContext extends ContributorMarketContext {
  isPreOpen: boolean;
  usesLivePrices: boolean;
}

async function resolveMarketEndContext(): Promise<MarketEndContext> {
  const now = new Date();
  const todayYmd = todayISTYmd(now);
  const currentYear = istDateParts(now).year;
  const dow = istDayOfWeek(now);

  const [isHoliday, isMarketOpen, hasToken, specialDays, latestHistory] = await Promise.all([
    isTradingHoliday(now).catch(() => false),
    isMarketOpenAsync().catch(() => false),
    hasValidToken().catch(() => false),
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

async function fetchLiveEndPrices(
  symbols: string[],
  isPreOpen: boolean
): Promise<Map<string, number>> {
  const livePrices = new Map<string, number>();
  if (symbols.length === 0) return livePrices;

  try {
    const instrumentKeyMap = await getInstrumentKeys(symbols);
    const instrumentKeys = Array.from(instrumentKeyMap.values());
    if (instrumentKeys.length === 0) return livePrices;

    let quotesFetched = false;
    try {
      const fullQuotes = await getFullQuotes(instrumentKeys);
      if (fullQuotes.size > 0) {
        quotesFetched = true;
        for (const [symbol, key] of instrumentKeyMap.entries()) {
          const q = fullQuotes.get(key) || fullQuotes.get(key.replace(/\|/g, ':'));
          if (q) {
            const iep =
              q.indicative_equilibrium_price && q.indicative_equilibrium_price > 0
                ? q.indicative_equilibrium_price
                : undefined;
            const prevClose = q.prev_close_price || q.ohlc?.close || q.last_price;
            const activePrice = isPreOpen && iep ? iep : q.last_price || iep || prevClose;
            if (activePrice && activePrice > 0) {
              livePrices.set(symbol, activePrice);
            }
          }
        }
      }
    } catch (err) {
      financeLogger.warn('[Contributors] Full quote fetch failed, falling back to V3 LTP:', err);
    }

    if (!quotesFetched) {
      const quotes = await getLiveQuoteV3(instrumentKeys);
      for (const [symbol, key] of instrumentKeyMap.entries()) {
        const q = quotes.get(key);
        if (q?.last_price && q.last_price > 0) {
          livePrices.set(symbol, q.last_price);
        }
      }
    }
  } catch (err) {
    financeLogger.warn('[Contributors] Live price fetch failed, using historical close:', err);
  }

  return livePrices;
}

/**
 * Computes pure mark-to-market per-stock P&L contributions for all 7 periods:
 * WTD, 7D (today + last 6 days when live), MTD, 30D, YTD, 1Y, and ALL.
 */
export async function getPeriodContributors(): Promise<PeriodContributorsResponse> {
  const ctx = await resolveMarketEndContext();

  const [transactionsRaw, symbolMappings, sectorMappingsList] = await Promise.all([
    prisma.transaction.findMany({
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    }),
    prisma.symbolMapping.findMany(),
    prisma.sectorMapping.findMany({
      select: { symbol: true, sector: true },
    }),
  ]);

  if (transactionsRaw.length === 0) {
    return createEmptyContributorsResponse(ctx);
  }

  const resolveSymbol = getSymbolResolver(symbolMappings);
  const transactions: ResolvedTx[] = transactionsRaw.map((tx) => ({
    date: tx.date,
    ymd: todayISTYmd(tx.date),
    symbol: resolveSymbol(tx.symbol),
    type: tx.type,
    quantity: tx.quantity,
    price: tx.price,
    splitRatio: tx.splitRatio,
    newSymbol: tx.newSymbol ? resolveSymbol(tx.newSymbol) : null,
  }));

  const windows = buildPeriodWindows(ctx.todayYmd, ctx.effectiveEndYmd, transactions[0].ymd);
  const boundedStarts = windows
    .filter((w) => w.baselineCutoffYmd !== null)
    .map((w) => w.startYmd);
  const earliestStartYmd = boundedStarts.reduce((min, cur) => (cur < min ? cur : min), boundedStarts[0]);
  const historyLookbackYmd = shiftYmd(earliestStartYmd, -30);

  const allCanonicalSymbols = new Set<string>();
  for (const tx of transactions) {
    allCanonicalSymbols.add(tx.symbol);
    if (tx.newSymbol) allCanonicalSymbols.add(tx.newSymbol);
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
  const lookbackDate = utcMidnightOfISTDate(historyLookbackYmd);
  const endDateObj = utcMidnightOfISTDate(ctx.effectiveEndYmd);

  const stockHistoryArrays = await Promise.all(
    symbolChunks.map((chunk) =>
      prisma.stockHistory.findMany({
        where: {
          symbol: { in: chunk },
          date: { gte: lookbackDate, lte: endDateObj },
        },
        select: { date: true, symbol: true, close: true },
      })
    )
  );
  const stockHistory = stockHistoryArrays.flat();

  const symbolsWithRecentHistory = new Set(stockHistory.map((h) => h.symbol));
  const missingSymbols = Array.from(querySymbols).filter(
    (s) => !symbolsWithRecentHistory.has(s)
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

  // Determine currently active symbols for live quote fetching & AMFI lookup
  const quickEngine = new PortfolioEngine();
  for (const tx of transactions) {
    if (tx.ymd > ctx.effectiveEndYmd) break;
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

  const [livePriceMap, amfiMap] = await Promise.all([
    ctx.usesLivePrices ? fetchLiveEndPrices(activeSymbols, ctx.isPreOpen) : Promise.resolve(new Map<string, number>()),
    getAMFICategoriesBatch(Array.from(allCanonicalSymbols)).catch(() => new Map<string, MarketCapCategory>()),
  ]);

  const sectorMap = new Map<string, string>();
  for (const s of sectorMappingsList) {
    sectorMap.set(s.symbol, s.sector);
  }
  for (const m of symbolMappings) {
    const oldSector = sectorMap.get(m.oldSymbol);
    const newSector = sectorMap.get(m.newSymbol);
    if (oldSector && !newSector) sectorMap.set(m.newSymbol, oldSector);
    else if (newSector && !oldSector) sectorMap.set(m.oldSymbol, newSector);
  }

  return computePeriodContributorsFromData({
    ctx,
    transactions,
    symbolMappings,
    stockHistory,
    fallbackPriceMap,
    livePriceMap,
    sectorMap,
    amfiMap,
    historyLookbackYmd,
  });
}
