import type { InstrumentData } from '@/lib/instrument-service';
import type { RebalanceOrderItem } from '@/lib/types';

type Lookup = (symbol: string) => Promise<Pick<InstrumentData, 'exchange' | 'instrumentType'> | undefined>;

// Recheck edited orders as well as new ones. Never trust a browser-supplied series.
export async function resolveOrderSeries(orders: RebalanceOrderItem[], lookup: Lookup): Promise<RebalanceOrderItem[]> {
  return Promise.all(orders.map(async order => {
    if (order.exchange !== 'NSE') return order;
    const symbol = order.symbol.replace(/-BE$/i, '');
    const instrument = await lookup(symbol);
    if (instrument?.exchange !== 'NSE') {
      throw new Error(`Cannot verify the NSE series for ${symbol}. Refresh the rebalance before opening Kite.`);
    }
    return { ...order, symbol, isBE: instrument.instrumentType === 'BE' };
  }));
}
