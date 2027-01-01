import type { DashboardLedger } from './finance/dashboard-ledger';
import { prisma, chunkArray } from '@/lib/db';
import { differenceInCalendarDays } from 'date-fns';
import { unstable_cache } from 'next/cache';
import type { AMFICategory, MarketCapCategory } from './amfi';
import { getSymbolResolver, getApplicablePeriod, periodToString, getPreviousPeriod, stringToPeriod, resolveCapCategory } from './amfi';
import { stripSeriesSuffix } from './symbol-utils';
import { getTotalMarketConstituents } from './index-constituents';
import { calculateBrokerageCharges, calculateCapitalGainsTax, ChargesBreakdown, TaxBreakdown } from './charges';

export interface ExitRecord {
    id: string; // Composite ID
    symbol: string;
    sellDate: Date;
    quantity: number; // Avg or cumulative? Cumulative for the cycle.
    buyDate: Date; // Initial buy date of the cycle
    buyPrice: number; // Avg buy price
    sellPrice: number; // Avg sell price
    changePercent: number;
    gainLoss: number;           // Gross P&L (before charges & tax)
    timeHeld: number; // Days
    marketCapCategory?: MarketCapCategory;
    // Computed cost fields
    chargesBreakdown?: ChargesBreakdown; // Itemized transaction charges
    taxBreakdown?: TaxBreakdown;         // STCG or LTCG tax
    netGainLoss?: number;                // gainLoss - totalCharges - taxAmount
}

interface TradeCycle {
    symbol: string;
    startDate: Date;
    totalBoughtQty: number;
    totalCost: number; // needed for cycle tracking
    cumulativeCost: number;
    cumulativeRevenue: number;
    cumulativeSoldQty: number;
    currentQty: number;
    // To handle splits correctly, we need to adjust 'totalBoughtQty' AND 'currentQty'.
    // cumulativeCost stays same (you paid what you paid).
}

async function getPortfolioExitsInternal(): Promise<ExitRecord[]> {
    const [transactionsRaw, symbolMappings] = await Promise.all([
        prisma.transaction.findMany({ orderBy: { date: 'asc' } }),
        prisma.symbolMapping.findMany({ select: { oldSymbol: true, newSymbol: true } }),
    ]);

    const exits = calculateExits(transactionsRaw, symbolMappings);
    if (exits.length === 0) {
        return exits;
    }

    // Group exits by applicable AMFI period and fetch classifications in a single batched pass
    const periodToExits = new Map<string, { symbol: string; date: Date }[]>();
    const allNormalizedSymbols = new Set<string>();
    const symbolToNormalized = new Map<string, string>();
    for (const exit of exits) {
        const periodStr = periodToString(getApplicablePeriod(exit.sellDate));
        let list = periodToExits.get(periodStr);
        if (!list) {
            list = [];
            periodToExits.set(periodStr, list);
        }
        list.push({ symbol: exit.symbol, date: exit.sellDate });
        const normalized = stripSeriesSuffix(exit.symbol.replace(/\.(NS|BO)$/i, '').toUpperCase().trim());
        symbolToNormalized.set(exit.symbol, normalized);
        allNormalizedSymbols.add(normalized);
    }

    // Expand symbols via the already-loaded symbolMappings (zero extra DB query)
    const symbolToMapped = new Map<string, string[]>();
    const expandedSymbols = new Set(allNormalizedSymbols);
    for (const m of symbolMappings) {
        const oldU = m.oldSymbol.toUpperCase();
        const newU = m.newSymbol.toUpperCase();
        if (allNormalizedSymbols.has(oldU)) {
            expandedSymbols.add(newU);
            const list = symbolToMapped.get(oldU) ?? [];
            list.push(newU);
            symbolToMapped.set(oldU, list);
        }
        if (allNormalizedSymbols.has(newU)) {
            expandedSymbols.add(oldU);
            const list = symbolToMapped.get(newU) ?? [];
            list.push(oldU);
            symbolToMapped.set(newU, list);
        }
    }

    // Determine available AMFI periods once (replaces N * aMFIClassification.count queries)
    const availablePeriodsRows = await prisma.aMFIClassification.groupBy({
        by: ['period'],
        orderBy: { period: 'desc' },
    });
    const availablePeriods = availablePeriodsRows.map(r => r.period);
    const availableSet = new Set(availablePeriods);

    const resolveEffectivePeriod = (targetPeriodStr: string): string | null => {
        if (availableSet.has(targetPeriodStr)) return targetPeriodStr;
        const parsed = stringToPeriod(targetPeriodStr);
        if (parsed) {
            const prevStr = periodToString(getPreviousPeriod(parsed));
            if (availableSet.has(prevStr)) return prevStr;
        }
        return availablePeriods[0] ?? null;
    };

    const effectivePeriods = new Set<string>();
    const periodMap = new Map<string, string | null>();
    for (const pStr of periodToExits.keys()) {
        const eff = resolveEffectivePeriod(pStr);
        periodMap.set(pStr, eff);
        if (eff) effectivePeriods.add(eff);
    }

    // Single batched query across all needed periods + expanded symbols
    const classByPeriod = new Map<string, Map<string, AMFICategory>>();
    if (effectivePeriods.size > 0) {
        const symbolChunks = chunkArray(Array.from(expandedSymbols));
        const rowsArrays = await Promise.all(
            symbolChunks.map(chunk =>
                prisma.aMFIClassification.findMany({
                    where: {
                        period: { in: Array.from(effectivePeriods) },
                        symbol: { in: chunk },
                    },
                    select: { period: true, symbol: true, category: true },
                })
            )
        );
        for (const row of rowsArrays.flat()) {
            let map = classByPeriod.get(row.period);
            if (!map) {
                map = new Map<string, AMFICategory>();
                classByPeriod.set(row.period, map);
            }
            map.set(row.symbol.toUpperCase(), row.category as AMFICategory);
        }
    }

    // Resolve Total Market constituents per period (in-memory JSON lookup)
    const totalMarketByPeriod = new Map<string, Set<string>>();
    await Promise.all(
        Array.from(periodToExits.entries()).map(async ([periodStr, items]) => {
            totalMarketByPeriod.set(periodStr, await getTotalMarketConstituents(items[0].date));
        })
    );

    for (const exit of exits) {
        const periodStr = periodToString(getApplicablePeriod(exit.sellDate));
        const effPeriod = periodMap.get(periodStr);
        if (!effPeriod) {
            exit.marketCapCategory = 'Small';
            continue;
        }
        const normalized = symbolToNormalized.get(exit.symbol) ?? exit.symbol.toUpperCase();
        const amfiMap = classByPeriod.get(effPeriod);
        let amfiCategory: AMFICategory | undefined = amfiMap?.get(normalized);
        if (!amfiCategory) {
            for (const ms of symbolToMapped.get(normalized) ?? []) {
                amfiCategory = amfiMap?.get(ms);
                if (amfiCategory) break;
            }
        }
        if (amfiCategory && amfiCategory !== 'Micro') {
            exit.marketCapCategory = amfiCategory as MarketCapCategory;
        } else {
            const inTotalMarket = totalMarketByPeriod.get(periodStr)?.has(normalized) ?? false;
            exit.marketCapCategory = resolveCapCategory(amfiCategory ?? null, inTotalMarket);
        }
    }

    // Sort by Sell Date Descending
    return exits.sort((a, b) => b.sellDate.getTime() - a.sellDate.getTime());
}

const getPortfolioExitsCached = unstable_cache(
    getPortfolioExitsInternal,
    ['portfolio-exits'],
    { tags: ['portfolio-data', 'transactions'], revalidate: 3600 }
);

export async function getPortfolioExits(): Promise<ExitRecord[]> {
    try {
        return await getPortfolioExitsCached();
    } catch {
        return getPortfolioExitsInternal();
    }
}

// Dashboard metrics need the trade cycles, without historical AMFI enrichment.
export function calculateExits(
    transactionsRaw: DashboardLedger['transactions'],
    symbolMappings: DashboardLedger['symbolMappings'],
) {
    const resolveSymbol = getSymbolResolver(symbolMappings);
    const transactions = transactionsRaw.map(t => ({
        ...t,
        symbol: resolveSymbol(t.symbol)
    }));

    const exits: ExitRecord[] = [];
    // Active cycles: Map<Symbol, Cycle>
    const cycles = new Map<string, TradeCycle>();

    for (const tx of transactions) {
        const existingCycle = cycles.get(tx.symbol);

        if (tx.type === 'BUY') {
            let cycle = existingCycle;
            if (!cycle) {
                // New Cycle Start
                cycle = {
                    symbol: tx.symbol,
                    startDate: tx.date,
                    totalBoughtQty: 0,
                    totalCost: 0,
                    cumulativeCost: 0,
                    cumulativeRevenue: 0,
                    cumulativeSoldQty: 0,
                    currentQty: 0
                };
                cycles.set(tx.symbol, cycle);
            }

            cycle!.totalBoughtQty += tx.quantity;
            cycle!.totalCost += (tx.quantity * tx.price);
            cycle!.cumulativeCost += (tx.quantity * tx.price);
            cycle!.currentQty += tx.quantity;

        } else if (tx.type === 'SELL') {
            if (existingCycle) {
                existingCycle.cumulativeRevenue += (tx.quantity * tx.price);
                existingCycle.cumulativeSoldQty += tx.quantity;
                existingCycle.currentQty -= tx.quantity;

                // Precision check for zero
                if (existingCycle.currentQty <= 0.0001) {
                    // EXIT DETECTED
                    const buyPrice = existingCycle.cumulativeCost / existingCycle.totalBoughtQty;
                    const sellPrice = existingCycle.cumulativeRevenue / existingCycle.cumulativeSoldQty;
                    const gainLoss = existingCycle.cumulativeRevenue - existingCycle.cumulativeCost;
                    const changePercent = (gainLoss / existingCycle.cumulativeCost) * 100;
                    const days = differenceInCalendarDays(tx.date, existingCycle.startDate);

                    // Compute charges and tax
                    const buyValue = existingCycle.cumulativeCost;
                    const sellValue = existingCycle.cumulativeRevenue;
                    const chargesBreakdown = calculateBrokerageCharges(buyValue, sellValue);
                    const taxBreakdown = calculateCapitalGainsTax(gainLoss, days);
                    const netGainLoss = gainLoss - chargesBreakdown.totalCharges - taxBreakdown.taxAmount;

                    exits.push({
                        id: `${tx.symbol}-${tx.date.toISOString()}`,
                        symbol: tx.symbol,
                        sellDate: tx.date,
                        quantity: existingCycle.totalBoughtQty, // Total volume traded in this cycle
                        buyDate: existingCycle.startDate,
                        buyPrice,
                        sellPrice,
                        changePercent,
                        gainLoss,
                        timeHeld: days,
                        chargesBreakdown,
                        taxBreakdown,
                        netGainLoss,
                    });

                    // Clear cycle
                    cycles.delete(tx.symbol);
                }
            }
        } else if (tx.type === 'SPLIT' || tx.type === 'BONUS') {
            if (existingCycle) {
                const ratio = tx.splitRatio || 1;
                // Adjust Qty. Cost remains same.
                existingCycle.totalBoughtQty *= ratio;
                existingCycle.currentQty *= ratio;
                existingCycle.cumulativeSoldQty *= ratio;
            }
        } else if (tx.type === 'SYMBOL_CHANGE') {
            if (existingCycle && tx.newSymbol) {
                const newCycle = { ...existingCycle, symbol: tx.newSymbol };
                cycles.delete(tx.symbol);
                cycles.set(tx.newSymbol, newCycle);
            }
        }
    }

    return exits;
}
