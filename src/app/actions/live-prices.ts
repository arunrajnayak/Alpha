'use server';

import { getActiveHoldingsSummary } from '@/lib/finance';
import { getMarketStatus } from '@/lib/market-holidays-cache';
import { hasValidToken } from '@/lib/upstox/auth';
import { getLiveQuotes } from '@/lib/upstox/client';
import { INDEX_KEYS, normalizeIndexKey } from '@/lib/upstox/indices';
import { getPortfolioInstrumentKeys } from '@/lib/upstox/portfolio-instruments';

// A null response asks the client to resync session state. In particular,
// pre-open needs the indicative price available only from full quotes.
export async function getLivePriceUpdates() {
  const [positions, market, authorized] = await Promise.all([
    getActiveHoldingsSummary(), getMarketStatus(), hasValidToken(),
  ]);
  if (!market.isOpen || !authorized) return null;

  const instruments = await getPortfolioInstrumentKeys(positions.map(row => row.symbol));
  const indices = Object.values(INDEX_KEYS);
  const quotes = await getLiveQuotes([...new Set([...instruments.values(), ...indices])]);
  const byKey = new Map(Array.from(quotes, ([key, quote]) => [normalizeIndexKey(key), quote]));
  const targets = [...instruments, ...indices.map(key => [key, key] as const)];
  return targets.flatMap(([symbol, key]) => {
    const quote = byKey.get(normalizeIndexKey(key));
    if (!quote || !Number.isFinite(quote.last_price) || quote.last_price <= 0) return [];
    return [{ symbol, ltp: quote.last_price, previousClose: quote.previous_close, volume: quote.volume }];
  });
}
