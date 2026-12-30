'use server';

import { prisma } from '@/lib/db';
import { daysAgo } from '@/lib/screener/dates';
import { todayISTYmd } from '@/lib/tz';
import { getHistoricalCandles } from '@/lib/upstox/client';
import { latestMood, moodSessionOpen } from '@/lib/live-mood-store';
import { fillMoodVolatility, moodStatus, type MoodReading } from '@/lib/live-mood';
import { marketMood } from '@/lib/market-mood';
import { fetchMarketHealthHistory } from './market-breadth';

export async function isMoodSessionOpen() {
  return moodSessionOpen();
}

export async function fetchMarketMood(): Promise<MoodReading | null> {
  const [open, provisional] = await Promise.all([
    moodSessionOpen().catch(() => false), latestMood().catch(() => null),
  ]);
  if (open && provisional) return { ...provisional, status: moodStatus(provisional, true, Date.now()) };
  if (provisional) {
    // While awaiting settlement, avoid scanning daily history on each poll.
    const history = await prisma.appConfig.findUnique({
      where: { key: 'market_health_history_daily' }, select: { updatedAt: true },
    });
    if (!history || history.updatedAt.getTime() < (provisional.asOf ?? 0)) {
      return { ...provisional, status: 'awaiting' };
    }
  }
  const daily = await confirmedMood(open);
  if (provisional && (!daily || daily.date < provisional.date)) return { ...provisional, status: 'awaiting' };
  return daily && { ...daily, status: open ? 'delayed' : 'confirmed' };
}

async function confirmedMood(open: boolean) {
  const result = await fetchMarketHealthHistory('ALL');
  const history = open ? result.history.filter(h => h.date < todayISTYmd()) : result.history;
  // Fill missing niftyVolEwma94 on the fly from deduplicated IndexHistory closes if needed.
  const needsVol = history.some(h => typeof h.niftyVolEwma94 !== 'number' || !Number.isFinite(h.niftyVolEwma94));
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
  return marketMood(fillMoodVolatility(history, byDate));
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
    orderBy: { date: 'desc' },
    take: 900,
  });
  for (const { date, close } of rows.reverse()) {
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
