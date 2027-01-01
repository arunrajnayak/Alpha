import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { todayISTYmd } from '../tz';
import { getPortfolioQuotes } from '../upstox/portfolio-quotes';

type Prices = [string, number][];

export async function fetchPrices(symbols: string[], preOpen: boolean, signal?: AbortSignal): Promise<Prices> {
  const { quotes } = await getPortfolioQuotes(symbols, {
    preOpen, includeDetails: false, signal,
  });
  return Array.from(quotes, ([symbol, quote]): [string, number] => [symbol, quote.last_price])
    .filter(([, price]) => price > 0);
}

const loadPrices = unstable_cache(
  (key: string, preOpen: boolean, _day: string) =>
    fetchPrices(JSON.parse(key), preOpen, AbortSignal.timeout(3500)),
  ['dashboard-quotes-v1'], { revalidate: 60, tags: ['portfolio-data'] },
);

// Share matching requests even when contributors and holdings order symbols differently.
const pricesForRender = cache(async (key: string, preOpen: boolean) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Instrument resolution and rate-limit backoffs also count toward the budget.
    return await Promise.race([
      loadPrices(key, preOpen, todayISTYmd()),
      new Promise<Prices>(resolve => { timer = setTimeout(() => resolve([]), 4000); }),
    ]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
});

export function dashboardPrices(symbols: string[], preOpen: boolean) {
  return pricesForRender(JSON.stringify([...symbols].sort()), preOpen);
}
