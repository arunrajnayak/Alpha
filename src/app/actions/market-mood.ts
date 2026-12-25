'use server';

import { prisma } from '@/lib/db';
import { daysAgo } from '@/lib/screener/dates';
import { todayISTYmd } from '@/lib/tz';
import { getHistoricalCandles } from '@/lib/upstox/client';
import { marketMood } from '@/lib/market-mood';
import { fetchMarketHealthHistory } from './market-breadth';

export async function fetchMarketMood() {
  const { history } = await fetchMarketHealthHistory('ALL');
  // Fill missing niftyVol20d on the fly from deduplicated IndexHistory closes if needed.
  const needsVol = history.some(h => typeof h.niftyVol20d !== 'number' || !Number.isFinite(h.niftyVol20d));
  if (!needsVol) return marketMood(history);

  const rows = await prisma.indexHistory.findMany({
    where: { symbol: 'NIFTY50' },
    select: { date: true, close: true },
    orderBy: { date: 'asc' },
  });
  const byDate = new Map<string, number>();
  for (const row of rows) {
    if (row.close <= 0) continue;
    const dStr = todayISTYmd(row.date);
    const dow = new Date(`${dStr}T00:00:00.000Z`).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    byDate.set(dStr, row.close);
  }
  const volByDate = new Map<string, number>();
  const rets: number[] = [];
  let prevClose = 0;
  let lastVol: number | undefined;
  for (const dStr of Array.from(byDate.keys()).sort()) {
    const close = byDate.get(dStr)!;
    if (close !== prevClose) {
      if (prevClose > 0) {
        rets.push((close - prevClose) / prevClose);
        if (rets.length >= 20) {
          const win = rets.slice(-20);
          const mean = win.reduce((a, b) => a + b, 0) / 20;
          const variance = win.reduce((a, b) => a + (b - mean) ** 2, 0) / 19;
          lastVol = Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
        }
      }
      prevClose = close;
    }
    if (lastVol !== undefined) volByDate.set(dStr, lastVol);
  }

  const enriched = history.map(h => ({
    ...h,
    niftyVol20d: typeof h.niftyVol20d === 'number' && Number.isFinite(h.niftyVol20d)
      ? h.niftyVol20d
      : volByDate.get(h.date),
  }));
  return marketMood(enriched);
}

// Only requested when a comparison is made. Navigation never needs the benchmark.
export async function fetchMoodBenchmark(): Promise<Record<string, number>> {
  const today = todayISTYmd();
  const closes: Record<string, number> = {};

  // 1. Always load IndexHistory first (fast, reliable, no token expiry risk).
  // Filter to IST weekdays so weekend forward-fills are skipped.
  const rows = await prisma.indexHistory.findMany({
    where: { symbol: 'NIFTY50' },
    select: { date: true, close: true },
    orderBy: { date: 'asc' },
    take: 900,
  });
  for (const { date, close } of rows) {
    if (!(close > 0)) continue;
    const dStr = todayISTYmd(date);
    const dow = new Date(`${dStr}T00:00:00.000Z`).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    closes[dStr] = close;
  }

  // 2. Overlay official Upstox V3 daily candles when available (exact exchange closes).
  const { candles } = await getHistoricalCandles('NSE_INDEX|Nifty 50', 'day', daysAgo(450, today), today)
    .catch(() => ({ candles: [] }));
  for (const candle of candles) {
    if (candle.close > 0) closes[candle.timestamp.slice(0, 10)] = candle.close;
  }

  return closes;
}
