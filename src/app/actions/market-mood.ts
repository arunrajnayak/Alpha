'use server';

import { marketMood } from '@/lib/market-mood';
import { fetchMarketHealthHistory } from './market-breadth';

export async function fetchMarketMood() {
  const { history } = await fetchMarketHealthHistory('1Y');
  return marketMood(history);
}
