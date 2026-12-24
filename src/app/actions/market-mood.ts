'use server';

import { prisma } from '@/lib/db';
import { daysAgo } from '@/lib/screener/dates';
import { todayISTYmd } from '@/lib/tz';
import { getHistoricalCandles } from '@/lib/upstox/client';
import { marketMood } from '@/lib/market-mood';
import { fetchMarketHealthHistory } from './market-breadth';

export async function fetchMarketMood() {
  const { history } = await fetchMarketHealthHistory('ALL');
  return marketMood(history);
}

// Only requested when a comparison is made. Navigation never needs the benchmark.
export async function fetchMoodBenchmark(): Promise<Record<string, number>> {
  const today = todayISTYmd();
  const { candles } = await getHistoricalCandles('NSE_INDEX|Nifty 50', 'day', daysAgo(450, today), today)
    .catch(() => ({ candles: [] }));
  const closes: Record<string, number> = {};
  for (const candle of candles) {
    if (candle.close > 0) closes[candle.timestamp.slice(0, 10)] = candle.close;
  }
  if (Object.keys(closes).length) return closes;

  // IndexHistory propagates prices over missing days. When the feed is offline,
  // omit repeated closes that cannot be distinguished from forward fills.
  const rows = await prisma.indexHistory.findMany({
    where: { symbol: 'NIFTY50' },
    select: { date: true, close: true },
    orderBy: { date: 'desc' },
    take: 500,
  });
  rows.forEach(({ date, close }, i) => {
    if (close > 0 && close !== rows[i + 1]?.close) closes[todayISTYmd(date)] = close;
  });
  return closes;
}
