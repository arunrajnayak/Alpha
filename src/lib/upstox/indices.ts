import type { MarketIndex } from './types';

/**
 * Index instrument keys for common indices
 * Verified from: https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz
 */
export const INDEX_KEYS = {
  'Nifty 50': 'NSE_INDEX|Nifty 50',
  'Nifty Midcap 100': 'NSE_INDEX|NIFTY MIDCAP 100',
  'Nifty Smallcap 250': 'NSE_INDEX|NIFTY SMLCAP 250',
  'Nifty Microcap 250': 'NSE_INDEX|NIFTY MICROCAP250',
  'Nifty 500 Momentum 50': 'NSE_INDEX|Nifty500Momentm50',
  'Nifty Next 50': 'NSE_INDEX|Nifty Next 50',
} as const;

export type IndexName = keyof typeof INDEX_KEYS;

// The REST and socket feeds can use different casing and separators.
export function normalizeIndexKey(key: string) {
  return key.replace(':', '|').replace(/\s/g, '').toUpperCase();
}

export function indexQuote(name: IndexName, price: number, previousClose: number): MarketIndex | null {
  if (!(price > 0 && previousClose > 0) || !Number.isFinite(price) || !Number.isFinite(previousClose)) return null;
  return { name, symbol: INDEX_KEYS[name], currentPrice: price, percentChange: (price - previousClose) / previousClose * 100 };
}

export function applyIndexTicks(indices: MarketIndex[], updates: Map<string, { ltp: number; previousClose: number }>) {
  const next = [...indices];
  for (const name of Object.keys(INDEX_KEYS) as IndexName[]) {
    const symbol = INDEX_KEYS[name];
    const tick = updates.get(symbol) ?? updates.get(name) ?? updates.get(symbol.split('|')[1]);
    if (!tick) continue;
    const quote = indexQuote(name, tick.ltp, tick.previousClose);
    if (!quote) continue;
    const i = next.findIndex(index => index.name === name);
    if (i < 0) next.push(quote);
    else next[i] = quote;
  }
  return next;
}
