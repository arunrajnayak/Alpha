import { parseEquityMargins } from './margins';
/**
 * Zerodha Portfolio & Margins Integration Service
 * Fetches true Demat holdings and real-time cash balances from Kite Connect Free APIs.
 */

import { getAuthenticatedKiteClient } from '@/lib/kite-client';
import { getPortfolioHoldings } from '@/lib/finance/holdings';
import { prisma } from '@/lib/db';
import { getSymbolResolver } from '@/lib/amfi';
import { logger } from '@/lib/logger';
import type { 
    KiteDematHolding, 
    DematReconciliationItem, 
    DematReconciliationSummary, 
    DematReconciliationResult,
    BrokerCashMetrics 
} from '@/lib/types';

const portfolioLogger = logger.scope('ZerodhaPortfolio');

/**
 * Fetch raw Demat holdings directly from Zerodha Kite Connect
 */
export async function fetchZerodhaHoldings(): Promise<KiteDematHolding[]> {
    try {
        const kc = await getAuthenticatedKiteClient();
        portfolioLogger.info('Fetching Demat holdings from Zerodha...');
        const rawHoldings = await kc.getHoldings();

        if (!Array.isArray(rawHoldings)) {
            portfolioLogger.warn('Invalid holdings response from Zerodha:', rawHoldings);
            return [];
        }

        portfolioLogger.info(`Retrieved ${rawHoldings.length} Demat holdings from Zerodha.`);

        return rawHoldings.map((h: any) => ({
            symbol: h.tradingsymbol,
            exchange: h.exchange,
            isin: h.isin,
            quantity: Number(h.quantity || 0),
            t1Quantity: Number(h.t1_quantity || 0),
            realisedQuantity: Number(h.realised_quantity || 0),
            authorisedQuantity: Number(h.authorised_quantity || 0),
            averagePrice: Number(h.average_price || 0),
            lastPrice: Number(h.last_price || 0),
            closePrice: Number(h.close_price || 0),
            pnl: Number(h.pnl || 0),
            pledgedQuantity: Number(h.pledged_quantity || 0),
            collateralQuantity: Number(h.collateral_quantity || 0),
            collateralType: h.collateral_type,
            discrepancy: Boolean(h.discrepancy),
        }));
    } catch (error) {
        portfolioLogger.error('Failed to fetch Demat holdings:', error);
        throw error;
    }
}

/**
 * Fetch today's (T0) executed CNC delivery trades from Zerodha Kite Connect.
 * Returns raw tradingsymbol -> net quantity (+BUY, -SELL).
 * Fails soft to an empty map so holdings reconciliation still works if trades are unavailable.
 */
async function fetchZerodhaTodayCncTrades(): Promise<Map<string, { netQty: number; avgPrice: number; totalBuyQty: number; totalBuyValue: number }>> {
    const netMap = new Map<string, { netQty: number; avgPrice: number; totalBuyQty: number; totalBuyValue: number }>();
    try {
        const kc = await getAuthenticatedKiteClient();
        portfolioLogger.info("Fetching today's (T0) executed trades from Zerodha...");
        const rawTrades = await kc.getTrades();

        if (!Array.isArray(rawTrades)) {
            portfolioLogger.warn('Invalid trades response from Zerodha:', rawTrades);
            return netMap;
        }

        for (const t of rawTrades as any[]) {
            // Only CNC (cash & carry / equity delivery) affects Demat holdings
            if (String(t.product || '').toUpperCase() !== 'CNC') continue;
            const sym = String(t.tradingsymbol || '').trim();
            const qty = Number(t.quantity || 0);
            const price = Number(t.average_price || 0);
            if (!sym || qty <= 0) continue;

            const side = String(t.transaction_type || '').toUpperCase();
            const signedQty = side === 'BUY' ? qty : side === 'SELL' ? -qty : 0;
            if (signedQty === 0) continue;

            const prev = netMap.get(sym) ?? { netQty: 0, avgPrice: 0, totalBuyQty: 0, totalBuyValue: 0 };
            prev.netQty += signedQty;
            if (side === 'BUY' && price > 0) {
                prev.totalBuyQty += qty;
                prev.totalBuyValue += qty * price;
                prev.avgPrice = prev.totalBuyValue / prev.totalBuyQty;
            }
            netMap.set(sym, prev);
        }

        portfolioLogger.info(`Aggregated T0 CNC trades across ${netMap.size} symbols.`);
    } catch (error) {
        portfolioLogger.warn("Failed to fetch today's trades from Zerodha (continuing without T0 adjustment):", error);
    }
    return netMap;
}

/**
 * Fetch available cash and margin balances from Zerodha Kite Connect
 * (Strictly informational: NEVER factored into NAV or XIRR)
 */
export async function fetchZerodhaMargins(): Promise<BrokerCashMetrics> {
    try {
        const kc = await getAuthenticatedKiteClient();
        portfolioLogger.info('Fetching margin and cash funds from Zerodha...');
        const margins = await kc.getMargins('equity');

        return parseEquityMargins(margins);
    } catch (error) {
        portfolioLogger.error('Failed to fetch Zerodha margins:', error);
        throw error;
    }
}

/**
 * Reconcile Alpha's calculated portfolio holdings with Zerodha Demat holdings
 */
export async function reconcilePortfolioWithZerodha(): Promise<DematReconciliationResult> {
    portfolioLogger.info('Starting portfolio reconciliation with Zerodha Demat...');

    // 1. Fetch Demat holdings, today's (T0) executed CNC trades, and symbol mappings in parallel
    const [alphaHoldings, dematHoldings, todayTradesRaw, symbolMappings] = await Promise.all([
        getPortfolioHoldings(),
        fetchZerodhaHoldings(),
        fetchZerodhaTodayCncTrades(),
        prisma.symbolMapping.findMany(),
    ]);

    const resolveSymbol = getSymbolResolver(symbolMappings);

    // Resolve today's CNC trades by canonical symbol
    const t0Map = new Map<string, { netQty: number; avgPrice: number }>();
    for (const [rawSym, info] of todayTradesRaw.entries()) {
        const canonical = resolveSymbol(rawSym);
        const existing = t0Map.get(canonical);
        if (existing) {
            existing.netQty += info.netQty;
            if (info.avgPrice > 0 && existing.avgPrice === 0) existing.avgPrice = info.avgPrice;
        } else {
            t0Map.set(canonical, { netQty: info.netQty, avgPrice: info.avgPrice });
        }
    }

    // 2. Fetch company names from AMFI
    const allSymbols = new Set<string>();
    alphaHoldings.forEach(h => allSymbols.add(h.symbol));
    dematHoldings.forEach(h => allSymbols.add(resolveSymbol(h.symbol)));
    t0Map.forEach((_, sym) => allSymbols.add(sym));

    const amfiRows = await prisma.aMFIClassification.findMany({
        where: { symbol: { in: Array.from(allSymbols) } },
        orderBy: { period: 'desc' },
        select: { symbol: true, companyName: true },
    });

    const companyNameMap = new Map<string, string>();
    for (const row of amfiRows) {
        if (!companyNameMap.has(row.symbol)) {
            companyNameMap.set(row.symbol, row.companyName);
        }
    }

    // 3. Index Alpha holdings by resolved symbol
    const alphaMap = new Map<string, typeof alphaHoldings[0]>();
    for (const h of alphaHoldings) {
        const canonical = resolveSymbol(h.symbol);
        alphaMap.set(canonical, h);
    }

    // 4. Index Demat holdings by resolved symbol
    const dematMap = new Map<string, KiteDematHolding>();
    for (const h of dematHoldings) {
        const canonical = resolveSymbol(h.symbol);
        // Combine if multiple listings exist (e.g. NSE + BSE)
        const existing = dematMap.get(canonical);
        if (existing) {
            const prevTotal = existing.quantity + existing.t1Quantity;
            const addTotal = h.quantity + h.t1Quantity;
            const newTotal = prevTotal + addTotal;
            if (newTotal > 0) {
                existing.averagePrice = ((existing.averagePrice * prevTotal) + (h.averagePrice * addTotal)) / newTotal;
            }
            existing.quantity += h.quantity;
            existing.t1Quantity += h.t1Quantity;
            existing.pledgedQuantity += h.pledgedQuantity;
            existing.realisedQuantity += h.realisedQuantity;
        } else {
            dematMap.set(canonical, { ...h, symbol: canonical });
        }
    }

    // 5. Compare & build reconciliation list
    const items: DematReconciliationItem[] = [];
    const processedSymbols = new Set<string>();

    // Check all Alpha holdings
    for (const [sym, alpha] of alphaMap.entries()) {
        processedSymbols.add(sym);
        const demat = dematMap.get(sym);

        const alphaQty = alpha.quantity;
        const settledQty = demat?.quantity ?? 0;
        const t1Qty = demat?.t1Quantity ?? 0;
        const t0Info = t0Map.get(sym);
        const t0Qty = t0Info?.netQty ?? 0;
        const totalZerodhaQty = settledQty + t1Qty + t0Qty;
        const deltaQty = totalZerodhaQty - alphaQty;
        const diffAbs = Math.abs(deltaQty);

        const currentPrice = demat?.lastPrice && demat.lastPrice > 0 ? demat.lastPrice : alpha.price;
        const alphaAvgPrice = alpha.invested > 0 && alphaQty > 0 ? alpha.invested / alphaQty : 0;
        const dematAvgPrice = demat?.averagePrice ?? t0Info?.avgPrice ?? 0;
        const pledgedQty = demat?.pledgedQuantity ?? 0;

        let status: DematReconciliationItem['status'];
        let potentialReason: string | undefined;

        if (totalZerodhaQty === 0) {
            status = 'missing_in_demat';
            potentialReason = 'Stock exists in Alpha ledger but zero balance in Demat. (May have been sold outside Alpha or transferred).';
        } else if (diffAbs < 0.001) {
            status = 'matched';
            const parts: string[] = [];
            if (t1Qty > 0) parts.push(`${t1Qty} T+1`);
            if (t0Qty !== 0) parts.push(`${t0Qty > 0 ? `+${t0Qty}` : t0Qty} T0 today`);
            if (parts.length > 0) {
                potentialReason = settledQty > 0
                    ? `Matched (${settledQty} settled, ${parts.join(', ')}).`
                    : `Matched (${parts.join(', ')} pending settlement).`;
            } else if (pledgedQty > 0) {
                potentialReason = `${pledgedQty} shares pledged as collateral.`;
            }
        } else {
            status = 'discrepancy';
            // Detect common corporate action multiples or reasons
            if (alphaQty > 0) {
                const ratio = totalZerodhaQty / alphaQty;
                if (Math.abs(ratio - 2) < 0.05) potentialReason = 'Likely 1:1 Stock Split or Bonus';
                else if (Math.abs(ratio - 3) < 0.05) potentialReason = 'Likely 2:1 Stock Split or Bonus';
                else if (Math.abs(ratio - 5) < 0.05) potentialReason = 'Likely 5:1 Stock Split';
                else if (Math.abs(ratio - 10) < 0.05) potentialReason = 'Likely 10:1 Stock Split';
                else if (Math.abs(settledQty - alphaQty) < 0.001) {
                    potentialReason = `Matches settled Demat quantity (${settledQty}), but ${t1Qty} unsettled T+1 shares not accounted for in Alpha.`;
                } else if (t1Qty > 0 && Math.abs(diffAbs - t1Qty) < 0.001) {
                    potentialReason = `Discrepancy of ${deltaQty > 0 ? `+${deltaQty}` : deltaQty} matches unsettled T+1 shares (${t1Qty}).`;
                }
            }
        }

        const alphaValue = alphaQty * currentPrice;
        const dematValue = totalZerodhaQty * currentPrice;
        const valueDiff = dematValue - alphaValue;

        items.push({
            symbol: sym,
            companyName: companyNameMap.get(sym) || sym,
            alphaQty,
            dematQty: totalZerodhaQty,
            settledQty,
            deltaQty,
            t1Qty,
            t0Qty,
            pledgedQty,
            alphaAvgPrice,
            dematAvgPrice,
            currentPrice,
            alphaValue,
            dematValue,
            valueDiff,
            status,
            potentialReason,
        });
    }

    // Check Demat holdings missing in Alpha
    for (const [sym, demat] of dematMap.entries()) {
        if (processedSymbols.has(sym)) continue;

        const alphaQty = 0;
        const settledQty = demat.quantity;
        const t1Qty = demat.t1Quantity;
        const t0Qty = t0Map.get(sym)?.netQty ?? 0;
        const totalZerodhaQty = settledQty + t1Qty + t0Qty;
        if (totalZerodhaQty === 0) continue;

        const deltaQty = totalZerodhaQty;
        const currentPrice = demat.lastPrice > 0 ? demat.lastPrice : demat.closePrice;
        const dematValue = totalZerodhaQty * currentPrice;

        items.push({
            symbol: sym,
            companyName: companyNameMap.get(sym) || sym,
            alphaQty,
            dematQty: totalZerodhaQty,
            settledQty,
            deltaQty,
            t1Qty,
            t0Qty,
            pledgedQty: demat.pledgedQuantity,
            alphaAvgPrice: 0,
            dematAvgPrice: demat.averagePrice,
            currentPrice,
            alphaValue: 0,
            dematValue,
            valueDiff: dematValue,
            status: 'missing_in_alpha',
            potentialReason: t1Qty > 0
                ? `Demat holding (${settledQty} settled + ${t1Qty} T+1) has no transactions in Alpha.`
                : 'Demat holding has no corresponding transactions in Alpha.',
        });
    }

    // 6. Sort items: Discrepancies first, then Missing in Alpha, Missing in Demat, then Matched (by value descending)
    const statusPriority: Record<DematReconciliationItem['status'], number> = {
        discrepancy: 1,
        missing_in_alpha: 2,
        missing_in_demat: 3,
        matched: 4,
    };

    items.sort((a, b) => {
        const pDiff = statusPriority[a.status] - statusPriority[b.status];
        if (pDiff !== 0) return pDiff;
        return Math.abs(b.valueDiff) - Math.abs(a.valueDiff);
    });

    // 7. Aggregate Summary
    let totalDematValue = 0;
    let totalAlphaValue = 0;
    let matchedCount = 0;
    let discrepancyCount = 0;
    let missingInAlphaCount = 0;
    let missingInDematCount = 0;
    let totalT1Shares = 0;
    let totalT0Shares = 0;
    let totalPledgedShares = 0;

    for (const it of items) {
        totalDematValue += it.dematValue;
        totalAlphaValue += it.alphaValue;
        totalT1Shares += it.t1Qty;
        totalT0Shares += Math.abs(it.t0Qty ?? 0);
        totalPledgedShares += it.pledgedQty;

        if (it.status === 'matched') matchedCount++;
        else if (it.status === 'discrepancy') discrepancyCount++;
        else if (it.status === 'missing_in_alpha') missingInAlphaCount++;
        else if (it.status === 'missing_in_demat') missingInDematCount++;
    }

    const summary: DematReconciliationSummary = {
        totalDematValue,
        totalAlphaValue,
        netDifferenceValue: totalDematValue - totalAlphaValue,
        totalDematStocks: dematMap.size,
        totalAlphaStocks: alphaMap.size,
        matchedCount,
        discrepancyCount,
        missingInAlphaCount,
        missingInDematCount,
        totalT1Shares,
        totalT0Shares,
        totalPledgedShares,
        lastSyncedAt: new Date().toISOString(),
    };

    portfolioLogger.info(`Reconciliation complete. Matched: ${matchedCount}, Discrepancies: ${discrepancyCount}, Missing in Alpha: ${missingInAlphaCount}, Missing in Demat: ${missingInDematCount}`);

    return { items, summary };
}
