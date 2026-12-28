'use server';

import { 
    buildCncLimitOrders,
    calculateRebalancePreflight, 
    generateKitePublisherBasket,
} from '@/lib/zerodha/orders';
import type { 
    RebalanceOrderItem, 
    RebalancePreflightSummary, 
} from '@/lib/types';
import { getSymbolResolver } from '@/lib/amfi';
import { prisma } from '@/lib/db';
import type { RebalanceAction } from '@/lib/rebalance';

export type ActionResponse<T> = {
    success: true;
    data: T;
} | {
    success: false;
    error: string;
    isAuthError?: boolean;
};

/**
 * Server action to generate pre-flight summary (margins, virtual contract note charges, available cash)
 * for proposed rebalance actions.
 */
export async function getRebalancePreflightAction(
    actionsOrOrders: RebalanceAction[] | RebalanceOrderItem[],
    priceMapRecord?: Record<string, number>
): Promise<ActionResponse<RebalancePreflightSummary>> {
    try {
        let orders: RebalanceOrderItem[];

        // Check if input is already RebalanceOrderItem[] or RebalanceAction[]
        if (actionsOrOrders.length > 0 && 'orderType' in actionsOrOrders[0]) {
            const resolve = getSymbolResolver(await prisma.symbolMapping.findMany());
            orders = (actionsOrOrders as RebalanceOrderItem[]).map(o => ({ ...o, symbol: resolve(o.symbol) }));
        } else {
            const priceMap = priceMapRecord ? new Map(Object.entries(priceMapRecord)) : undefined;
            orders = await buildCncLimitOrders(actionsOrOrders as RebalanceAction[], priceMap);
        }

        const data = await calculateRebalancePreflight(orders);
        return { success: true, data };
    } catch (error) {
        const msg = error instanceof Error ? error.message : 'Failed to calculate rebalance pre-flight';
        return {
            success: false,
            error: msg,
            isAuthError: msg.toLowerCase().includes('token') || msg.toLowerCase().includes('session') || msg.toLowerCase().includes('auth'),
        };
    }
}

/**
 * Server action to generate Kite Publisher Basket payload.
 */
export async function getKitePublisherBasketAction(
    orders: RebalanceOrderItem[]
): Promise<ActionResponse<{ actionUrl: string; apiKey: string; dataJson: string }>> {
    try {
        const payload = await generateKitePublisherBasket(orders);
        return { success: true, data: payload };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Failed to generate Kite Publisher basket',
        };
    }
}
