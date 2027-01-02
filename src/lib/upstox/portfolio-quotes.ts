import 'server-only';

import { getPortfolioInstrumentKeys } from '@/lib/upstox/portfolio-instruments';
import { logger } from '@/lib/logger';
import { getFullQuotes, getLiveQuotes } from './client';
import type { UpstoxFullQuote, UpstoxLiveQuote } from './types';

const log = logger.scope('PortfolioQuotes');

// The live dashboard needs OHLC and volume. Contributors only need the price,
// except during pre-open discovery when the indicative price takes priority.
export async function getPortfolioQuotes(
  symbols: string[],
  { preOpen, includeDetails, historical = false, signal }: {
    preOpen: boolean;
    includeDetails: boolean;
    historical?: boolean;
    signal?: AbortSignal;
  },
) {
  const quotes = new Map<string, UpstoxLiveQuote>();
  const details = new Map<string, UpstoxFullQuote>();
  let latestTradeTime = 0;
  if (!symbols.length) return { quotes, details, latestTradeTime };

  try {
    const instruments = await getPortfolioInstrumentKeys(symbols);
    const keys = [...new Set(instruments.values())];
    if (keys.length && (includeDetails || preOpen)) {
      try {
        const full = await getFullQuotes(keys, true, signal);
        for (const [symbol, key] of instruments) {
          const q = full.get(key) ?? full.get(key.replace('|', ':'));
          if (!q) continue;
          details.set(symbol, q);
          const iep = (q.indicative_equilibrium_price ?? 0) > 0 ? q.indicative_equilibrium_price : undefined;
          const previousClose = q.prev_close_price || q.ohlc?.close || q.last_price;
          const price = preOpen && iep ? iep : q.last_price || iep || previousClose;
          if (!(price > 0)) continue;
          quotes.set(symbol, {
            last_price: price,
            instrument_token: q.instrument_token || key,
            previous_close: previousClose,
            timestamp: q.ohlc?.ts,
            indicative_equilibrium_price: iep,
            is_pre_open: preOpen,
          });
          latestTradeTime = Math.max(latestTradeTime, q.ohlc?.ts || 0);
        }
      } catch (error) {
        log.warn('Full quotes unavailable', error);
      }
    }

    // Historical valuations use stored closing prices, so an LTP fallback is redundant.
    if (!historical) {
      const missing = [...instruments].filter(([symbol]) => !quotes.has(symbol));
      if (missing.length) {
        const prices = await getLiveQuotes([...new Set(missing.map(([, key]) => key))], true, signal);
        for (const [symbol, key] of missing) {
          const price = prices.get(key);
          if (!price) continue;
          quotes.set(symbol, price);
          latestTradeTime = Math.max(latestTradeTime, price.timestamp || 0);
        }
      }
    }
  } catch (error) {
    log.warn('Could not load all portfolio quotes', error);
  }
  return { quotes, details, latestTradeTime };
}
