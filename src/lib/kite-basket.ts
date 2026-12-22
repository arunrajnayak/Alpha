/**
 * Pure client-safe helpers for formatting and chunking Zerodha Kite Publisher baskets.
 */

import type { RebalanceOrderItem } from '@/lib/types';

/** Keep the portfolio key unchanged for prices, depth, and quantity edits. */
export function kiteTradingSymbol({ symbol, exchange, isBE }: RebalanceOrderItem): string {
  return exchange === 'NSE' && isBE && !/-BE$/i.test(symbol) ? `${symbol}-BE` : symbol;
}

export const KITE_BASKET_ACTION_URL = 'https://kite.zerodha.com/connect/basket';
export const MAX_KITE_BASKET_ORDERS = 20;

export interface KitePublisherOrder {
  variety: 'regular';
  tradingsymbol: string;
  exchange: 'NSE' | 'BSE';
  transaction_type: 'BUY' | 'SELL';
  order_type: 'LIMIT';
  quantity: number;
  price: number;
  product: 'CNC';
  readonly: boolean;
}

/**
 * Sorts orders SELL-first, then BUY, alphabetically by symbol within each side,
 * and maps them to the Kite Publisher Basket JSON format.
 */
export function toKitePublisherOrders(orders: RebalanceOrderItem[]): KitePublisherOrder[] {
  const sorted = [...orders].sort((a, b) => {
    if (a.transactionType !== b.transactionType) {
      return a.transactionType === 'SELL' ? -1 : 1;
    }
    return a.symbol.localeCompare(b.symbol);
  });

  return sorted.map((o) => ({
    variety: 'regular',
    tradingsymbol: kiteTradingSymbol(o),
    exchange: o.exchange,
    transaction_type: o.transactionType,
    order_type: 'LIMIT',
    quantity: o.quantity,
    price: o.price,
    product: 'CNC',
    readonly: false,
  }));
}

/**
 * Splits a list of items into fixed-size chunks (default 20, Kite Basket's limit).
 */
export function chunkOrders<T>(items: T[], chunkSize: number = MAX_KITE_BASKET_ORDERS): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, chunkSize);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}
