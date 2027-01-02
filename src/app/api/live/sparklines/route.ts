import { NextRequest, NextResponse } from 'next/server';
import { getAccessToken } from '@/lib/upstox/auth';
import { getPortfolioInstrumentKeys } from '@/lib/upstox/portfolio-instruments';
import { getActiveHoldingsSummary } from '@/lib/finance';
import { subDays } from 'date-fns';
import { istDayOfWeek, istTimeParts, todayISTYmd } from '@/lib/tz';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const sparklineLogger = logger.scope('LiveSparklines');

const MAX_CACHE_ENTRIES = 1024;
const sparklineCache = new Map<string, { points: number[]; expires: number }>();
const inflight = new Map<string, Promise<number[]>>();
const waiters: Array<() => void> = [];
let available = 8;

// Share the upstream concurrency budget across overlapping scroll windows.
async function withCandleSlot(task: () => Promise<number[]>) {
  if (available > 0) available--;
  else await new Promise<void>(resolve => waiters.push(resolve));
  try {
    return await task();
  } finally {
    const next = waiters.shift();
    if (next) next();
    else available++;
  }
}

let cachedPrevTradingDate: { todayYmd: string; prevDateStr: string } | null = null;

async function fetchCandlesForInstrument(
  instrumentKey: string,
  token: string,
  previousTradingDateStr: string,
  tryIntraday: boolean,
): Promise<number[]> {
  try {
    const signal = AbortSignal.timeout(5_000);
    const encodedKey = encodeURIComponent(instrumentKey);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    // 1. Only probe /intraday when today is a trading day and regular market has started (>= 09:15 IST).
    // Skipping this on weekends, holidays, and pre-market cuts Upstox HTTP calls in half.
    if (tryIntraday) {
      const intradayUrl = `https://api.upstox.com/v3/historical-candle/intraday/${encodedKey}/minutes/5`;
      const res = await fetch(intradayUrl, { headers, signal, cache: 'no-store' });

      if (res.status === 429 || res.status >= 500) return [];
      if (res.ok) {
        const json = await res.json();
        const candles = json?.data?.candles || [];
        if (candles.length > 0) {
          return processCandles(candles);
        }
      }
    }

    // 2. Fallback to previous completed trading day (e.g. weekends, holidays, pre-market < 9:15 AM)
    const fallbackUrl = `https://api.upstox.com/v3/historical-candle/${encodedKey}/minutes/5/${previousTradingDateStr}/${previousTradingDateStr}`;
    const fallbackRes = await fetch(fallbackUrl, { headers, signal, cache: 'no-store' });

    if (fallbackRes.ok) {
      const fallbackJson = await fallbackRes.json();
      const fallbackCandles = fallbackJson?.data?.candles || [];
      if (fallbackCandles.length > 0) {
        return processCandles(fallbackCandles);
      }
    }

    return [];
  } catch (err) {
    sparklineLogger.warn(`Failed to fetch candles for ${instrumentKey}:`, err);
    return [];
  }
}

/**
 * Upstox candles are returned newest-first: [timestamp, open, high, low, close, volume, oi].
 * We want chronological order (oldest to newest) and sample ~20 points for sparkline.
 */
function processCandles(rawCandles: Array<[string, number, number, number, number, number, number]>): number[] {
  if (!rawCandles || rawCandles.length === 0) return [];

  // Reverse so it's chronological: oldest -> newest
  const sorted = [...rawCandles].reverse();
  const closes = sorted.map(c => c[4]); // close price

  // If we have <= 25 points, return all
  if (closes.length <= 25) return closes;

  // Sample down to ~20-25 points preserving first and last
  const targetCount = 20;
  const step = (closes.length - 1) / (targetCount - 1);
  const sampled: number[] = [];

  for (let i = 0; i < targetCount; i++) {
    const idx = Math.min(Math.round(i * step), closes.length - 1);
    sampled.push(closes[idx]);
  }

  // Ensure last point is exactly the most recent close
  sampled[sampled.length - 1] = closes[closes.length - 1];

  return sampled;
}

async function getPreviousTradingDate(): Promise<string> {
  const todayYmd = todayISTYmd();
  if (cachedPrevTradingDate?.todayYmd === todayYmd) {
    return cachedPrevTradingDate.prevDateStr;
  }

  let d = subDays(new Date(), 1);
  let prevDateStr = todayISTYmd(d);
  // If weekend or holiday, step back
  for (let i = 0; i < 10; i++) {
    const day = istDayOfWeek(d);
    const isHoliday = await isTradingHoliday(d);
    if (day >= 1 && day <= 5 && !isHoliday) {
      prevDateStr = todayISTYmd(d);
      break;
    }
    d = subDays(d, 1);
  }

  cachedPrevTradingDate = { todayYmd, prevDateStr };
  return prevDateStr;
}

export async function GET(request: NextRequest) {
  try {
    const now = Date.now();
    const { searchParams } = new URL(request.url);
    const symbolsParam = searchParams.get('symbols');

    let symbols: string[] = [];
    if (symbolsParam) {
      symbols = symbolsParam.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    } else {
      const activeHoldings = await getActiveHoldingsSummary();
      symbols = activeHoldings.map(h => h.symbol);
    }

    if (symbols.length === 0) {
      return NextResponse.json({ status: 'success', sparklines: {} });
    }

    symbols = [...new Set(symbols)].sort();
    const currentDate = new Date();
    const day = istDayOfWeek(currentDate);
    const isWeekday = day >= 1 && day <= 5;
    const { hour, minute } = istTimeParts(currentDate);
    const marketStartedTime = hour * 60 + minute >= 9 * 60 + 15;
    const isHolidayToday = isWeekday ? await isTradingHoliday(currentDate) : true;
    const tryIntraday = isWeekday && !isHolidayToday && marketStartedTime;
    const isRegularSession = tryIntraday && hour * 60 + minute < 15 * 60 + 45;
    const session = todayISTYmd(currentDate) + (tryIntraday ? ':intraday:' : ':previous:');
    const interval = (isRegularSession ? 5 : 15) * 60_000;
    const expires = (Math.floor(now / interval) + 1) * interval;
    const missing: string[] = [];
    const results = new Map<string, number[] | Promise<number[]>>();
    for (const symbol of symbols) {
      const key = session + symbol;
      const hit = sparklineCache.get(key);
      const pending = inflight.get(key);
      if (hit && hit.expires > now) results.set(symbol, hit.points);
      else if (pending) results.set(symbol, pending);
      else missing.push(symbol);
    }

    if (missing.length) {
      const inputs = Promise.all([
        getAccessToken().catch(() => ''),
        getPortfolioInstrumentKeys(missing),
        getPreviousTradingDate(),
      ]);
      for (const symbol of missing) {
        const key = session + symbol;
        const pending = inputs.then(async ([token, keys, previous]) => {
          const instrument = keys.get(symbol);
          if (!instrument) return [];
          const points = await withCandleSlot(() =>
            fetchCandlesForInstrument(instrument, token, previous, tryIntraday)
          );
          if (points.length) {
            if (sparklineCache.size >= MAX_CACHE_ENTRIES) {
              const oldest = sparklineCache.keys().next().value;
              if (oldest) sparklineCache.delete(oldest);
            }
            sparklineCache.set(key, { points, expires });
          }
          return points;
        }).finally(() => inflight.delete(key));
        inflight.set(key, pending);
        results.set(symbol, pending);
      }
    }

    const entries = await Promise.all(symbols.map(async symbol => [symbol, await results.get(symbol)] as const));
    const sparklines = Object.fromEntries(entries.filter(([, points]) => points?.length));
    return NextResponse.json({
      status: 'success',
      sparklines,
      cached: !missing.length,
    }, {
      headers: {
        'Cache-Control': symbolsParam && Object.keys(sparklines).length === symbols.length
          ? `public, s-maxage=${Math.max(0, Math.floor((expires - Date.now()) / 1000))}`
          : 'private, no-store',
      },
    });
  } catch (err: any) {
    sparklineLogger.error('Failed to get intraday sparklines:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch sparklines' },
      { status: 500 }
    );
  }
}
