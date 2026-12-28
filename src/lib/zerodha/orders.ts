/**
 * Zerodha Orders & Rebalance Execution Service
 * Manages strictly CNC Limit Orders, margin pre-flight checks,
 * virtual contract note charges, and execution sequencing.
 */

import { getAuthenticatedKiteClient, getStoredZerodhaToken } from '@/lib/kite-client';
import { prisma } from '@/lib/db';
import { getSymbolResolver } from '@/lib/amfi';
import { logger } from '@/lib/logger';
import { estimateCharges } from '@/lib/rebalance-preview';
import { money } from '@/lib/rebalance';
import type { RebalanceAction } from '@/lib/rebalance';
import type { 
    RebalanceOrderItem, 
    RebalancePreflightSummary
} from '@/lib/types';
import { getInstrumentData } from '@/lib/instrument-service';
import { resolveOrderSeries } from './order-series';
import { KITE_BASKET_ACTION_URL, kiteTradingSymbol, toKitePublisherOrders } from '@/lib/kite-basket';

const orderLogger = logger.scope('ZerodhaOrders');

import { getTickSize, roundToTick } from '@/lib/tick-utils';
export { getTickSize, roundToTick };

/**
 * Builds strictly CNC Limit order items from RebalanceActions.
 * Orders are sequenced: SELL orders first, then BUY orders.
 * Default Limit Price is exact current LTP rounded to ₹0.05 tick size.
 */
export async function buildCncLimitOrders(
    actions: RebalanceAction[],
    priceMap?: Map<string, number>
): Promise<RebalanceOrderItem[]> {
    const symbolMappings = await prisma.symbolMapping.findMany();
    const resolveSymbol = getSymbolResolver(symbolMappings);

    const orders: RebalanceOrderItem[] = [];

    for (const a of actions) {
        if (!a.qty || a.qty <= 0) continue;

        const canonicalSymbol = resolveSymbol(a.symbol);
        const ltp = priceMap?.get(a.symbol) ?? (a.value > 0 && a.qty > 0 ? a.value / a.qty : 0);
        const limitPrice = roundToTick(ltp);

        orders.push({
            symbol: canonicalSymbol,
            exchange: 'NSE', // Primary Indian equity exchange
            transactionType: a.action,
            quantity: Math.round(a.qty),
            orderType: 'LIMIT', // STRICTLY LIMIT ORDER
            product: 'CNC',     // STRICTLY CASH & CARRY (DELIVERY)
            price: limitPrice,
            currentPrice: ltp,
            currentQty: a.currentQty,
            targetQty: a.targetQty,
        });
    }

    // Sequence: SELL orders first to release margin, then BUY orders
    orders.sort((x, y) => {
        if (x.transactionType === y.transactionType) return 0;
        return x.transactionType === 'SELL' ? -1 : 1;
    });

    return orders;
}

export async function calculateRebalancePreflight(
    orders: RebalanceOrderItem[]
): Promise<RebalancePreflightSummary> {
    orders = await resolveOrderSeries(orders, getInstrumentData);
    const turnover = (side: string) => money(orders.reduce((sum, o) =>
        sum + (o.transactionType === side ? o.quantity * o.price : 0), 0));
    const totalBuyValue = turnover('BUY');
    const totalSellValue = turnover('SELL');
    const result: RebalancePreflightSummary = {
        orders, totalBuyValue, totalSellValue, netCashImpact: money(totalSellValue - totalBuyValue),
        requiredMargin: null, chargesSource: 'estimate', checkedAt: new Date().toISOString(),
        charges: estimateCharges(totalBuyValue, totalSellValue), hasActiveSession: false,
        kiteApiKey: process.env.ZERODHA_API_KEY || undefined,
    };
    if (!orders.length || !await getStoredZerodhaToken()) return result;
    try {
        const kc = await getAuthenticatedKiteClient();
        const payload = orders.map(o => ({
            exchange: o.exchange, tradingsymbol: kiteTradingSymbol(o), transaction_type: o.transactionType,
            variety: 'regular', product: 'CNC', order_type: 'LIMIT', quantity: o.quantity,
        }));
        const [margin, note] = await Promise.allSettled([
            kc.orderBasketMargins(payload.map((o, i) => ({ ...o, price: orders[i].price })), true),
            kc.getvirtualContractNote(payload.map((o, i) => ({
                ...o, order_id: String(i + 1), average_price: orders[i].price,
            }))),
        ]);
        result.hasActiveSession = margin.status === 'fulfilled' || note.status === 'fulfilled';
        if (margin.status === 'fulfilled') {
            const required = margin.value?.initial?.total ?? margin.value?.final?.total;
            if (Number.isFinite(required) && required >= 0) result.requiredMargin = money(required);
        }
        if (note.status === 'fulfilled' && Array.isArray(note.value) && note.value.length === orders.length) {
            const fees = { brokerage: 0, stt: 0, exchangeTurnover: 0, gst: 0, sebiCharges: 0, stampDuty: 0 };
            for (const item of note.value) {
                const c = item.charges;
                fees.brokerage += Number(c.brokerage);
                fees.stt += Number(c.transaction_tax);
                fees.exchangeTurnover += Number(c.exchange_turnover_charge);
                fees.gst += Number(c.gst?.total ?? c.gst);
                fees.sebiCharges += Number(c.sebi_turnover_charge);
                fees.stampDuty += Number(c.stamp_duty);
            }
            const totalCharges = money(Object.values(fees).reduce((sum, v) => sum + v, 0));
            if (totalCharges > 0 && Object.values(fees).every(v => Number.isFinite(v) && v >= 0)) {
                result.charges = { ...fees, totalCharges };
                result.chargesSource = 'kite';
            }
        }
    } catch (error) {
        orderLogger.warn('Broker check unavailable', error);
    }
    return result;
}

/**
 * Generate Kite Publisher Basket payload.
 * Generates parameters for submitting directly to https://kite.zerodha.com/connect/basket.
 */
export async function generateKitePublisherBasket(
    orders: RebalanceOrderItem[]
): Promise<{ actionUrl: string; apiKey: string; dataJson: string }> {
    const apiKey = process.env.ZERODHA_API_KEY || '';
    if (!apiKey) {
        throw new Error('ZERODHA_API_KEY is not configured');
    }

    const publisherOrders = toKitePublisherOrders(await resolveOrderSeries(orders, getInstrumentData));

    return {
        actionUrl: KITE_BASKET_ACTION_URL,
        apiKey,
        dataJson: JSON.stringify(publisherOrders),
    };
}
