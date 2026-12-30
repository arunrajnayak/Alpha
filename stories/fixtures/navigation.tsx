import { Activity } from 'lucide-react';

export const checkMarketStatus = async () => ({ isOpen: true, timings: [], lastDataDate: null });
export const useRecompute = () => ({ isRecomputing: false });
export const MarketMoodIcon = Activity;

export async function searchStocks(query: string) {
  const symbol = query.toUpperCase();
  await new Promise(resolve => setTimeout(resolve, symbol === 'SLOW' ? 700 : 10));
  return Array.from({ length: 12 }, (_, i) => ({
    symbol: symbol + (i + 1),
    name: 'Synthetic company',
    exchange: 'NSE',
    sector: 'Industrials',
  }));
}
