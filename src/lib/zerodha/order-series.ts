import type { InstrumentData } from '@/lib/instrument-service';
import type { RebalanceOrderItem } from '@/lib/types';
import { roundToTick } from '../tick-utils';

type Lookup = (symbol: string) => Promise<Pick<InstrumentData, 'exchange' | 'instrumentType' | 'tickSize' | 'lotSize'> | undefined>;

export async function resolveOrderSeries(orders: RebalanceOrderItem[], lookup: Lookup): Promise<RebalanceOrderItem[]> {
  const seen = new Set<string>();
  return Promise.all(orders.map(async order => {
    const symbol = order.exchange === 'NSE' ? order.symbol.replace(/-BE$/i, '') : order.symbol;
    const key = order.exchange + ':' + symbol.toUpperCase();
    if (seen.has(key)) throw Error('Duplicate order for ' + symbol);
    seen.add(key);
    if (!['NSE', 'BSE'].includes(order.exchange) || !['BUY', 'SELL'].includes(order.transactionType) ||
        order.orderType !== 'LIMIT' || order.product !== 'CNC' ||
        !Number.isSafeInteger(order.quantity) || order.quantity <= 0 ||
        !Number.isFinite(order.price) || order.price <= 0 ||
        !Number.isSafeInteger(Math.round(order.price * 100) * order.quantity) ||
        (order.transactionType === 'SELL' && order.currentQty !== undefined && order.quantity > order.currentQty)) {
      throw Error('Invalid CNC limit order for ' + symbol);
    }
    if (order.exchange === 'BSE') return order;
    const instrument = await lookup(symbol);
    if (instrument?.exchange !== 'NSE' || !['EQ', 'EQUITY', 'BE'].includes(instrument.instrumentType)) {
      throw Error('Cannot verify the NSE series for ' + symbol + '. Refresh the rebalance before opening Kite.');
    }
    if (order.quantity % (instrument.lotSize || 1) || roundToTick(order.price, instrument.tickSize) !== order.price) {
      throw Error('Check the lot size and price tick for ' + symbol);
    }
    return { ...order, symbol, isBE: instrument.instrumentType === 'BE' };
  }));
}
