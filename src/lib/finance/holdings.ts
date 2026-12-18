import { prisma, chunkArray } from '@/lib/db';
import { startOfDay, format, differenceInDays, parse as parseDateFns } from 'date-fns';
import xirr from 'xirr';
import { unstable_cache } from 'next/cache';
import { getInstrumentKeys } from '../instrument-service';
import { getLTP, hasValidToken } from '../upstox-client';
import { getAMFICategoriesBatch } from '../amfi';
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
            if (data.qty > 0.01) {
                active.push({ symbol, quantity: data.qty, invested: data.invested });
            }
        }
        return active;
    },
    ['active-holdings-summary'],
    { tags: ['portfolio-holdings', 'transactions', 'portfolio-data'], revalidate: 300 }
);

interface CachedInventoryHolding {
    symbol: string;
    quantity: number;
    invested: number;
    holdingPeriodDays?: number;
}

const getCachedInventoryHoldings = unstable_cache(
    async (): Promise<CachedInventoryHolding[]> => {
        const engine = await computePortfolioState();
        const today = startOfDay(new Date());
        const active: CachedInventoryHolding[] = [];

        for (const [symbol, data] of engine.holdings) {
            if (data.qty <= 0.01) continue;

            const batches = engine.inventory.get(symbol);
            let holdingPeriodDays: number | undefined;
            if (batches && batches.length > 0) {
                let totalQty = 0;
                let weightedDays = 0;
                for (const batch of batches) {
                    if (batch.qty <= 0) continue;
                    const days = differenceInDays(today, startOfDay(batch.date));
                    weightedDays += days * batch.qty;
                    totalQty += batch.qty;
                }
                if (totalQty > 0) {
                    holdingPeriodDays = Math.round(weightedDays / totalQty);
                }
            }

            active.push({
                symbol,
                quantity: data.qty,
                invested: data.invested,
                holdingPeriodDays,
            });
        }
        return active;
    },
    ['portfolio-inventory-holdings-v1'],
    { tags: ['portfolio-holdings', 'transactions', 'portfolio-data'], revalidate: 300 }
);

const getCachedHoldingsMetadata = unstable_cache(
    async (sortedSymbolsKey: string) => {
        const symbols = sortedSymbolsKey ? sortedSymbolsKey.split(',') : [];
        if (symbols.length === 0) {
            return {
                sectors: {} as Record<string, string>,
                amfiCategories: {} as Record<string, string>,
                instrumentKeys: {} as Record<string, string>,
            };
        }

        let sectorMap = new Map<string, string>();
        const [symbolMappingsForSector, amfiCategories, instrumentKeyMap] = await Promise.all([
            prisma.symbolMapping.findMany().catch(() => []),
            getAMFICategoriesBatch(symbols),
            getInstrumentKeys(symbols).catch(() => new Map<string, string>()),
        ]);

        try {
            const expandedSymbols = new Set(symbols);
            for (const m of symbolMappingsForSector) {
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

            for (const m of symbolMappingsForSector) {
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
            financeLogger.warn('[Portfolio] Sector lookup failed:', (error as Error).message);
        }

        return {
            sectors: Object.fromEntries(sectorMap),
            amfiCategories: Object.fromEntries(amfiCategories),
            instrumentKeys: Object.fromEntries(instrumentKeyMap),
        };
    },
    ['portfolio-holdings-metadata-v1'],
    { tags: ['portfolio-data'], revalidate: 3600 }
);

async function fetchLatestHistoryPrices(symbols: string[]): Promise<Map<string, number>> {
    const priceMap = new Map<string, number>();
    if (symbols.length === 0) return priceMap;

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
    for (const p of latestPricesArrays.flat()) {
        priceMap.set(p.symbol, p.close);
    }
    return priceMap;
}

async function getPortfolioHoldingsInternal(options?: { useLivePrices?: boolean; includeDemergers?: boolean }) {
    let activeHoldings: CachedInventoryHolding[];
    try {
        activeHoldings = await getCachedInventoryHoldings();
    } catch {
        const engine = await computePortfolioState();
        const today = startOfDay(new Date());
        activeHoldings = [];
        for (const [symbol, data] of engine.holdings) {
            if (data.qty <= 0.01) continue;
            const batches = engine.inventory.get(symbol);
            let holdingPeriodDays: number | undefined;
            if (batches && batches.length > 0) {
                let totalQty = 0;
                let weightedDays = 0;
                for (const batch of batches) {
                    if (batch.qty <= 0) continue;
                    weightedDays += differenceInDays(today, startOfDay(batch.date)) * batch.qty;
                    totalQty += batch.qty;
                }
                if (totalQty > 0) holdingPeriodDays = Math.round(weightedDays / totalQty);
            }
            activeHoldings.push({ symbol, quantity: data.qty, invested: data.invested, holdingPeriodDays });
        }
    }

    if (activeHoldings.length === 0) {
        return [];
    }

    const symbols = activeHoldings.map(h => h.symbol);
    const sortedSymbolsKey = [...symbols].sort().join(',');
    const metadata = await getCachedHoldingsMetadata(sortedSymbolsKey);

    // Optionally fetch live prices (LTP) during market hours
    let livePriceMap: Map<string, number> | null = null;
    if (options?.useLivePrices && USE_UPSTOX) {
        try {
            const instrumentKeyEntries = Object.entries(metadata.instrumentKeys);
            const instrumentKeys = instrumentKeyEntries.map(([, key]) => key);

            if (instrumentKeys.length > 0) {
                const ltpMap = await getLTP(instrumentKeys);
                livePriceMap = new Map<string, number>();

                for (const [symbol, key] of instrumentKeyEntries) {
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

    // Only query StockHistory for symbols that did not receive a live LTP
    const missingPriceSymbols = livePriceMap
        ? symbols.filter(sym => !livePriceMap!.has(sym))
        : symbols;
    const priceMap = await fetchLatestHistoryPrices(missingPriceSymbols);

    // Build final holdings array
    const validHoldings = activeHoldings.map(h => {
        const price = livePriceMap?.get(h.symbol) ?? priceMap.get(h.symbol) ?? 0;
        const currentValue = h.quantity * price;
        const pnl = currentValue - h.invested;
        const pnlPercent = h.invested > 0 ? (pnl / h.invested) * 100 : 0;

        // Get market cap category (already includes 'Nano' via getCategoriesBatch)
        const marketCapCategory = metadata.amfiCategories[h.symbol] || 'Small';

        return {
            symbol: h.symbol,
            quantity: h.quantity,
            invested: h.invested,
            currentValue,
            price,
            pnl,
            pnlPercent,
            marketCap: 0, // No longer fetching raw market cap value
            marketCapCategory,
            sector: metadata.sectors[h.symbol],
            holdingPeriodDays: h.holdingPeriodDays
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
    ['portfolio-holdings-list'],
    { tags: ['portfolio-data'], revalidate: 300 }
);

export async function getPortfolioHoldings(options?: { useLivePrices?: boolean; includeDemergers?: boolean }) {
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
