import { prisma, chunkArray } from '@/lib/db';
import { startOfDay, format, differenceInDays, parse as parseDateFns } from 'date-fns';
import xirr from 'xirr';
import { unstable_cache } from 'next/cache';
import { getInstrumentKeys } from '../instrument-service';
import { getLTP, hasValidToken } from '../upstox-client';
import { getAMFICategoriesBatch, getAMFIPeriodStatus } from '../amfi';
import {
    ACTIVE_HOLDING_QTY_THRESHOLD,
    expandSymbolsWithMappings,
    propagateMapAcrossMappings,
    resolveMarketCapCr,
} from './market-cap-lookup';
import { isMarketOpenAsync } from '../marketHours';
import { financeLogger } from '@/lib/logger';
import { fetchNSECorporateActions } from '@/lib/nse-api';
import { computePortfolioState } from './recalculation';
import { Holding, MarketCapResult } from './types';
import { getDividendTotalBySymbol } from '../dividends';

// Feature flag for Upstox migration - set to true to use Upstox as primary data source
const USE_UPSTOX = process.env.USE_UPSTOX !== 'false'; // Default to true

export interface ActiveHoldingSummary {
    symbol: string;
    quantity: number;
    invested: number;
}

/**
 * Cached active holdings summary (symbol, quantity, invested).
 * Avoids re-processing all historical transactions on every live dashboard render.
 */
export const getActiveHoldingsSummary = unstable_cache(
    async (): Promise<ActiveHoldingSummary[]> => {
        const engine = await computePortfolioState();
        const active: ActiveHoldingSummary[] = [];
        for (const [symbol, data] of engine.holdings) {
            if (data.qty > ACTIVE_HOLDING_QTY_THRESHOLD) {
                active.push({ symbol, quantity: data.qty, invested: data.invested });
            }
        }
        return active;
    },
    ['active-holdings-summary'],
    { tags: ['portfolio-holdings', 'transactions', 'portfolio-data'], revalidate: 300 }
);

async function getPortfolioHoldingsInternal(options?: { useLivePrices?: boolean; includeDemergers?: boolean }) {
    const symbolMappings = await prisma.symbolMapping.findMany({
        select: { oldSymbol: true, newSymbol: true },
    });
    const engine = await computePortfolioState(undefined, symbolMappings);

    return priceHoldings(engine, symbolMappings, options);
}

export async function priceHoldings(
    engine: Awaited<ReturnType<typeof computePortfolioState>>,
    symbolMappings: Array<{ oldSymbol: string; newSymbol: string }>,
    options?: { useLivePrices?: boolean; includeDemergers?: boolean },
) {
    const activeHoldings: { symbol: string; quantity: number; invested: number }[] = [];
    for (const [symbol, data] of engine.holdings) {
        if (data.qty > ACTIVE_HOLDING_QTY_THRESHOLD) {
             activeHoldings.push({ symbol, quantity: data.qty, invested: data.invested });
        }
    }

    if (activeHoldings.length === 0) {
        return [];
    }

    const symbols = activeHoldings.map(h => h.symbol);

    async function loadCloses() {
        // Batch fetch latest prices for all active holdings (batched to avoid SQLite expression tree limit)
        const priceChunks = chunkArray(symbols);
        const latestDatesArrays = await Promise.all(
            priceChunks.map(chunk =>
                prisma.stockHistory.groupBy({
                    by: ['symbol'],
                    where: { symbol: { in: chunk } },
                    _max: { date: true }
                })
            )
        );
        const latestDates = latestDatesArrays.flat();

        // Batch the OR conditions for latest prices
        const orConditions = latestDates.map(ld => ({
            symbol: ld.symbol,
            date: ld._max.date!
        }));
        const orChunks = chunkArray(orConditions);
        const latestPricesArrays = await Promise.all(
            orChunks.map(chunk =>
                prisma.stockHistory.findMany({
                    where: { OR: chunk },
                    select: { symbol: true, close: true }
                })
            )
        );
        const latestPrices = latestPricesArrays.flat();

        const priceMap = new Map<string, number>();
        for (const p of latestPrices) {
            priceMap.set(p.symbol, p.close);
        }
        return priceMap;
    }

    async function loadLive() {
        // Optionally fetch live prices (LTP) during market hours
        let livePriceMap: Map<string, number> | null = null;
        if (options?.useLivePrices && USE_UPSTOX) {
            try {
                const instrumentKeyMap = await getInstrumentKeys(symbols);
                const instrumentKeys = Array.from(instrumentKeyMap.values());

                if (instrumentKeys.length > 0) {
                    const ltpMap = await getLTP(instrumentKeys);
                    livePriceMap = new Map<string, number>();

                    for (const [symbol, key] of instrumentKeyMap.entries()) {
                        const price = ltpMap.get(key);
                        if (price !== undefined) {
                            livePriceMap.set(symbol, price);
                        }
                    }
                }
            } catch (error) {
                financeLogger.warn('[Portfolio] Live price fetch failed, falling back to latest close:', error);
            }
        }
        return livePriceMap;
    }

    async function loadSectors() {
        // Fetch sector mappings (batched to avoid SQLite expression tree limit)
        // Reuse preloaded symbolMappings to handle renamed/delisted stocks
        let sectorMap = new Map<string, string>();
        try {
            // Build expanded symbol list (include both old and new symbols)
            const expandedSymbols = new Set(symbols);
            for (const m of symbolMappings) {
                if (symbols.includes(m.oldSymbol)) expandedSymbols.add(m.newSymbol);
                if (symbols.includes(m.newSymbol)) expandedSymbols.add(m.oldSymbol);
            }

            const sectorChunks = chunkArray(Array.from(expandedSymbols));
            const sectorMappingsArrays = await Promise.all(
                sectorChunks.map(chunk =>
                    prisma.sectorMapping.findMany({
                        where: { symbol: { in: chunk } },
                        select: { symbol: true, sector: true }
                    })
                )
            );
            const sectorMappings = sectorMappingsArrays.flat();
            sectorMap = new Map(sectorMappings.map((s: { symbol: string; sector: string }) => [s.symbol, s.sector]));

            // Extend sector mappings using symbol mappings (for renamed/delisted stocks)
            for (const m of symbolMappings) {
                const oldSector = sectorMap.get(m.oldSymbol);
                const newSector = sectorMap.get(m.newSymbol);

                if (oldSector && !newSector) {
                    sectorMap.set(m.newSymbol, oldSector);
                } else if (newSector && !oldSector) {
                    sectorMap.set(m.oldSymbol, newSector);
                }
            }
            financeLogger.info(`[Portfolio] Fetched ${sectorMappings.length} sector mappings, extended to ${sectorMap.size} for ${symbols.length} symbols`);
        } catch (error) {
            // Table may not exist yet - continue without sector data
            financeLogger.warn('[Portfolio] Sector lookup failed:', (error as Error).message);
        }
        return sectorMap;
    }

    async function loadCaps() {
        const amfiStatus = await status.catch(() => null);
        const marketCapMap = new Map<string, number>();
        try {
            const expanded = expandSymbolsWithMappings(symbols, symbolMappings);

            const expChunks = chunkArray(Array.from(expanded));
            const activePeriod = amfiStatus?.hasData ? amfiStatus.applicablePeriod : undefined;
            const [mcapArrays, amfiMcapArrays] = await Promise.all([
                Promise.all(
                    expChunks.map(chunk =>
                        prisma.stockMarketCap.findMany({
                            where: { symbol: { in: chunk } },
                            select: { symbol: true, marketCap: true },
                        })
                    )
                ),
                Promise.all(
                    expChunks.map(chunk =>
                        prisma.aMFIClassification.findMany({
                            where: {
                                symbol: { in: chunk },
                                ...(activePeriod ? { period: activePeriod } : {}),
                            },
                            orderBy: { period: 'desc' },
                            select: { symbol: true, avgMarketCap: true },
                        })
                    )
                ),
            ]);

            const bhavcopyMcap = new Map<string, number>();
            for (const row of mcapArrays.flat()) {
                if (row.marketCap > 0) {
                    bhavcopyMcap.set(row.symbol.toUpperCase(), row.marketCap);
                }
            }

            const amfiMcap = new Map<string, number>();
            for (const row of amfiMcapArrays.flat()) {
                const sym = row.symbol.toUpperCase();
                if (!amfiMcap.has(sym) && row.avgMarketCap > 0) {
                    amfiMcap.set(sym, row.avgMarketCap);
                }
            }

            // Propagate independently so fresh bhavcopy data always beats stale AMFI data across renames
            propagateMapAcrossMappings(bhavcopyMcap, symbolMappings);
            propagateMapAcrossMappings(amfiMcap, symbolMappings);

            for (const s of symbols) {
                const val = resolveMarketCapCr(s, bhavcopyMcap, amfiMcap);
                if (val > 0) {
                    marketCapMap.set(s, val);
                }
            }
        } catch (error) {
            financeLogger.warn('[Portfolio] StockMarketCap lookup failed:', (error as Error).message);
        }
        return marketCapMap;
    }

    const status = getAMFIPeriodStatus();
    const [priceMap, livePriceMap, sectorMap, amfiCategories, marketCapMap] = await Promise.all([
        loadCloses(), loadLive(), loadSectors(), getAMFICategoriesBatch(symbols, undefined, status), loadCaps(),
    ]);

    const today = startOfDay(new Date());
    const holdingPeriodDaysMap = new Map<string, number>();
    for (const [symbol, batches] of engine.inventory.entries()) {
        if (!batches || batches.length === 0) continue;
        let totalQty = 0;
        let weightedDays = 0;
        for (const batch of batches) {
            if (batch.qty <= 0) continue;
            const days = differenceInDays(today, startOfDay(batch.date));
            weightedDays += days * batch.qty;
            totalQty += batch.qty;
        }
        if (totalQty > 0) {
            holdingPeriodDaysMap.set(symbol, Math.round(weightedDays / totalQty));
        }
    }

    // Build final holdings array
    const validHoldings = activeHoldings.map(h => {
        const price = livePriceMap?.get(h.symbol) ?? priceMap.get(h.symbol) ?? 0;
        const currentValue = h.quantity * price;
        const pnl = currentValue - h.invested;
        const pnlPercent = h.invested > 0 ? (pnl / h.invested) * 100 : 0;

        // Get market cap category (already includes 'Nano' via getCategoriesBatch)
        const marketCapCategory = amfiCategories.get(h.symbol) || 'Small';

        return {
            symbol: h.symbol,
            quantity: h.quantity,
            invested: h.invested,
            currentValue,
            price,
            pnl,
            pnlPercent,
            marketCap: marketCapMap.get(h.symbol) ?? 0,
            marketCapCategory,
            sector: sectorMap.get(h.symbol),
            holdingPeriodDays: holdingPeriodDaysMap.get(h.symbol)
        };
    });

    // Enrich with upcoming demerger alerts (next 90 days) if requested
    if (options?.includeDemergers) {
      try {
        const now = new Date();
        const futureDate = new Date(now);
        futureDate.setDate(futureDate.getDate() + 90);
        const demergerActions = await fetchNSECorporateActions(now, futureDate, 'DEMERGER');
        if (demergerActions && demergerActions.length > 0) {
          const holdingSymbols = new Set(validHoldings.map(h => h.symbol));
          for (const action of demergerActions) {
            if (action.series !== 'EQ' || !holdingSymbols.has(action.symbol)) continue;
            // Parse NSE date "24-Apr-2025"
            const exDate = parseDateFns(action.exDate, 'dd-MMM-yyyy', new Date());
            if (isNaN(exDate.getTime())) continue;
            const daysUntil = differenceInDays(exDate, now);
            if (daysUntil < 0) continue; // Already past
            const holding = validHoldings.find(h => h.symbol === action.symbol);
            if (holding) {
              (holding as Record<string, unknown>).upcomingDemerger = {
                exDate: format(exDate, 'dd-MMM-yyyy'),
                daysUntil,
              };
            }
          }
        }
      } catch (err) {
        financeLogger.warn('[Portfolio] Upcoming demerger check failed:', (err as Error).message);
      }
    }

    return validHoldings.sort((a, b) => b.currentValue - a.currentValue);
}

const getPortfolioHoldingsCached = unstable_cache(
    getPortfolioHoldingsInternal,
    ['portfolio-holdings-list-v3'],
    { tags: ['portfolio-data'], revalidate: 300 }
);

export async function getPortfolioHoldings(options?: { useLivePrices?: boolean; includeDemergers?: boolean }) {
    if (options?.useLivePrices === false) {
        try {
            return await getPortfolioHoldingsCached(options);
        } catch {
            return getPortfolioHoldingsInternal(options);
        }
    }

    // Use live prices during market hours when Upstox token is available
    const [hasToken, marketOpen] = await Promise.all([
        hasValidToken(),
        isMarketOpenAsync()
    ]);

    const shouldUseLivePrices = options?.useLivePrices ?? (USE_UPSTOX && hasToken && marketOpen);

    if (shouldUseLivePrices) {
        return getPortfolioHoldingsInternal({ useLivePrices: true, includeDemergers: options?.includeDemergers });
    }

    try {
        return await getPortfolioHoldingsCached(options);
    } catch {
        return getPortfolioHoldingsInternal(options);
    }
}

// Fetch 1-year price history for sparkline charts
export async function getStockPriceHistory(symbols: string[]): Promise<Map<string, { date: string; close: number }[]>> {
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    // Batch queries to avoid SQLite expression tree limit
    const historyChunks = chunkArray(symbols);
    const historyArrays = await Promise.all(
        historyChunks.map(chunk =>
            prisma.stockHistory.findMany({
                where: {
                    symbol: { in: chunk },
                    date: { gte: oneYearAgo }
                },
                orderBy: { date: 'asc' }
            })
        )
    );
    const history = historyArrays.flat();

    // Group by symbol and sample to ~52 data points (weekly)
    const result = new Map<string, { date: string; close: number }[]>();

    for (const symbol of symbols) {
        const symbolHistory = history.filter(h => h.symbol === symbol);

        // Sample to weekly data points for performance
        const step = Math.max(1, Math.floor(symbolHistory.length / 52));
        const sampled = symbolHistory
            .filter((_, i) => i % step === 0 || i === symbolHistory.length - 1)
            .map(h => ({
                date: format(h.date, 'yyyy-MM-dd'),
                close: h.close
            }));

        result.set(symbol, sampled);
    }

    return result;
}

async function getHistoricalPortfolioHoldingsInternal() {
    const engine = await computePortfolioState();

    const symbols = Array.from(engine.holdings.keys());

    if (symbols.length === 0) {
        return [];
    }

    // Batch fetch all latest prices (batched to avoid SQLite expression tree limit)
    const histPriceChunks = chunkArray(symbols);
    const latestDatesArrays = await Promise.all(
        histPriceChunks.map(chunk =>
            prisma.stockHistory.groupBy({
                by: ['symbol'],
                where: { symbol: { in: chunk } },
                _max: { date: true }
            })
        )
    );
    const latestDates = latestDatesArrays.flat();

    const orConditions = latestDates
        .filter(ld => ld._max.date !== null)
        .map(ld => ({
            symbol: ld.symbol,
            date: ld._max.date!
        }));
    const orChunks = chunkArray(orConditions);
    const latestPricesArrays = await Promise.all(
        orChunks.map(chunk =>
            prisma.stockHistory.findMany({
                where: { OR: chunk },
                select: { symbol: true, close: true }
            })
        )
    );
    const latestPrices = latestPricesArrays.flat();

    const priceMap = new Map<string, number>();
    for (const p of latestPrices) {
        priceMap.set(p.symbol, p.close);
    }

    // Fetch dividends per symbol
    const dividendMap = await getDividendTotalBySymbol().catch(() => new Map<string, number>());

    const finalHoldings = symbols.map(sym => {
        const h = engine.holdings.get(sym)!;
        const currentPrice = priceMap.get(sym) || 0;

        const safeQty = Math.abs(h.qty) < 0.01 ? 0 : h.qty;
        const safeCurrentVal = safeQty * currentPrice;
        const safeCostOfHeld = Math.abs(h.qty) < 0.01 ? 0 : h.invested;

        const unrealizedPnl = safeCurrentVal - safeCostOfHeld;
        const dividends = dividendMap.get(sym) || 0;
        const totalPnl = h.realizedPnl + unrealizedPnl + dividends;

        return {
            symbol: sym,
            quantity: safeQty,
            currentPrice,
            currentValue: safeCurrentVal,
            invested: safeCostOfHeld,
            realizedPnl: h.realizedPnl,
            unrealizedPnl: unrealizedPnl,
            totalPnl: totalPnl,
            dividends: dividends
        };
    });

    return finalHoldings.sort((a, b) => b.totalPnl - a.totalPnl);
}

// Keep a placeholder for the rest to be deleted in part 2 if needed

export const getHistoricalPortfolioHoldings = unstable_cache(
    getHistoricalPortfolioHoldingsInternal,
    ['portfolio-historical-holdings'],
    { tags: ['portfolio-data'], revalidate: 3600 }
);


export const getCachedTransactionCashFlows = unstable_cache(
    async () => {
        const transactions = await prisma.transaction.findMany({
            orderBy: { date: 'asc' },
            select: { type: true, quantity: true, price: true, date: true }
        });
        return transactions.map((t) => ({
            amount: t.type === 'BUY' ? -(t.quantity * t.price) : (t.quantity * t.price),
            when: t.date
        }));
    },
    ['portfolio-cashflows'],
    { tags: ['portfolio-data', 'transactions'], revalidate: 3600 }
);

export async function calculatePortfolioXIRR(currentValue: number) {
    if (currentValue <= 0) return 0;

    let flows: { amount: number; when: Date }[];
    try {
        flows = await getCachedTransactionCashFlows();
    } catch {
        const transactions = await prisma.transaction.findMany({
            orderBy: { date: 'asc' },
            select: { type: true, quantity: true, price: true, date: true }
        });
        flows = transactions.map((t) => ({
            amount: t.type === 'BUY' ? -(t.quantity * t.price) : (t.quantity * t.price),
            when: t.date
        }));
    }

    if (flows.length === 0) return 0;

    // Add current valuation
    const allFlows = [
        ...flows,
        {
            amount: currentValue,
            when: new Date()
        }
    ];

    try {
        const rate = xirr(allFlows);
        return rate * 100; // Convert to percentage
    } catch (e) {
        financeLogger.error("XIRR Calculation failed:", e);
        return 0;
    }
}

export const getPortfolioRealizedStats = unstable_cache(
    async () => {
        const engine = await computePortfolioState();
        return {
            realizedPnL: engine.realizedPnl,
            tradeStats: engine.getTradeStats(),
        };
    },
    ['portfolio-realized-stats'],
    { tags: ['portfolio-data', 'transactions'], revalidate: 3600 }
);

// Shared helper for market cap segmentation with concurrent fetching
export async function computeMarketCapSegmentation(
    holdings: Holding[]
): Promise<MarketCapResult> {
    // Fetch AMFI classifications for all holdings
    // getCategoriesBatch now uses resolveCapCategory internally, returning Nano where appropriate
    const symbols = holdings.map(h => h.symbol);
    const categories = await getAMFICategoriesBatch(symbols);

    let large = 0, mid = 0, small = 0, micro = 0, nano = 0;

    for (const holding of holdings) {
        const category = categories.get(holding.symbol) || 'Small';

        switch (category) {
            case 'Large': large += holding.currentValue; break;
            case 'Mid':   mid   += holding.currentValue; break;
            case 'Small': small += holding.currentValue; break;
            case 'Micro': micro += holding.currentValue; break;
            case 'Nano':  nano  += holding.currentValue; break;
        }
    }

    return { large, mid, small, micro, nano };
}
