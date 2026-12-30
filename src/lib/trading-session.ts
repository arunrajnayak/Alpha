import 'server-only';
import { prisma, chunkArray } from '@/lib/db';
import { isMarketOpenAsync } from '@/lib/marketHours';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { getSpecialTradingDays } from '@/lib/upstox/market-info';
import { subDays } from 'date-fns';
import { istDayOfWeek, todayUTCMidnightForISTDay, todayISTYmd, istDateParts } from '@/lib/tz';
import { isPreOpenSession, isPreMarketClosed } from '@/lib/market-status-utils';

export async function readTradingSession(now = new Date()) {
  const [holiday, open, specialDays] = await Promise.all([
    isTradingHoliday(now),
    isMarketOpenAsync(),
    getSpecialTradingDays(istDateParts(now).year).catch(() => new Set<string>()),
  ]);
  const day = istDayOfWeek(now);
  const tradingDay = specialDays.has(todayISTYmd(now)) || (day >= 1 && day <= 5 && !holiday);
  const isPreOpen = tradingDay && isPreOpenSession(now);
  return {
    marketStatus: open ? 'OPEN' : isPreOpen ? 'PRE_OPEN' : 'CLOSED',
    isPreOpen,
    useHistoricalData: !open && !isPreOpen && (!tradingDay || isPreMarketClosed(now)),
  } as const;
}

// Helper to get the last N trading days' stock prices from history
export async function getLastTradingDayPrices(
  symbols: string[],
  lookbackDays: number = 10
): Promise<{
  lastDayPrices: Map<string, { close: number; date: Date }>;
  previousDayPrices: Map<string, { close: number; date: Date }>;
  lastTradingDate: Date | null;
}> {
  // Use IST-based "today" to correctly determine the date boundary
  const today = todayUTCMidnightForISTDay();
  const lookbackStart = subDays(today, lookbackDays);

  // Fetch recent stock history for all symbols
  const symbolChunks = chunkArray(symbols);
  const historyArrays = await Promise.all(
    symbolChunks.map(chunk =>
      prisma.stockHistory.findMany({
        where: {
          symbol: { in: chunk },
          date: { gte: lookbackStart, lt: today }
        },
        orderBy: { date: 'desc' }
      })
    )
  );
  const allHistory = historyArrays.flat();

  // Group by symbol and get the two most recent dates
  const symbolHistory = new Map<string, { close: number; date: Date }[]>();
  for (const record of allHistory) {
    const existing = symbolHistory.get(record.symbol) || [];
    existing.push({ close: record.close, date: record.date });
    symbolHistory.set(record.symbol, existing);
  }

  // Sort each symbol's history by date descending and take top 2
  const lastDayPrices = new Map<string, { close: number; date: Date }>();
  const previousDayPrices = new Map<string, { close: number; date: Date }>();
  let lastTradingDate: Date | null = null;

  for (const [symbol, history] of symbolHistory) {
    // Sort by date descending
    history.sort((a, b) => b.date.getTime() - a.date.getTime());

    if (history.length >= 1) {
      lastDayPrices.set(symbol, history[0]);
      // Track the most recent trading date across all symbols
      if (!lastTradingDate || history[0].date > lastTradingDate) {
        lastTradingDate = history[0].date;
      }
    }
    if (history.length >= 2) {
      previousDayPrices.set(symbol, history[1]);
    }
  }

  return { lastDayPrices, previousDayPrices, lastTradingDate };
}
