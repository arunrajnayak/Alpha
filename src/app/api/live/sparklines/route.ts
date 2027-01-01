import { NextRequest, NextResponse } from 'next/server';
import { getAccessToken } from '@/lib/upstox/auth';
import { getInstrumentKeys } from '@/lib/instrument-service';
import { getActiveHoldingsSummary } from '@/lib/finance';
import { format, subDays } from 'date-fns';
import { istDayOfWeek, istTimeParts, todayISTYmd } from '@/lib/tz';
import { toDateStr } from '@/lib/screener/dates';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const sparklineLogger = logger.scope('LiveSparklines');

interface SparklineCacheEntry {
  data: Record<string, number[]>;
  timestamp: number;
  ttlMs: number;
}

const MAX_CACHE_ENTRIES = 10;
const OPEN_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes during trading session
const CLOSED_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes when serving previous session candles
const sparklineCache = new Map<string, SparklineCacheEntry>();
const inflightSparklines = new Map<string, Promise<Record<string, number[]>>>();

let cachedPrevTradingDate: { todayYmd: string; prevDateStr: string } | null = null;

async function fetchCandlesForInstrument(
  instrumentKey: string,
  token: string,
  previousTradingDateStr: string,
  tryIntraday: boolean,
): Promise<number[]> {
  try {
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
      const res = await fetch(intradayUrl, { headers, cache: 'no-store' });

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
    const fallbackRes = await fetch(fallbackUrl, { headers, cache: 'no-store' });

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

// Concurrency limiter
async function mapConcurrent<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  const executing: Promise<void>[] = [];

  for (const item of items) {
    const p = fn(item).then(res => {
      results.push(res);
    });
    const e: Promise<void> = p.then(() => {
      executing.splice(executing.indexOf(e), 1);
    });
    executing.push(e);

    if (executing.length >= concurrency) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
  return results;
}

async function getPreviousTradingDate(): Promise<string> {
  const todayYmd = todayISTYmd();
  if (cachedPrevTradingDate?.todayYmd === todayYmd) {
    return cachedPrevTradingDate.prevDateStr;
  }

  let d = subDays(new Date(), 1);
  let prevDateStr = format(d, 'yyyy-MM-dd');
  // If weekend or holiday, step back
  for (let i = 0; i < 10; i++) {
    const day = istDayOfWeek(d);
    const isHoliday = await isTradingHoliday(d);
    if (day >= 1 && day <= 5 && !isHoliday) {
      prevDateStr = toDateStr(d);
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
    const cacheKey = symbols.join(',');
    const cached = sparklineCache.get(cacheKey);
    if (cached && now - cached.timestamp < cached.ttlMs) {
      return NextResponse.json({
        status: 'success',
        sparklines: cached.data,
        cached: true,
      });
    }

    const currentDate = new Date();
    const day = istDayOfWeek(currentDate);
    const isWeekday = day >= 1 && day <= 5;
    const { hour, minute } = istTimeParts(currentDate);
    const marketStartedTime = hour * 60 + minute >= 9 * 60 + 15;
    const isHolidayToday = isWeekday ? await isTradingHoliday(currentDate) : true;
    const tryIntraday = isWeekday && !isHolidayToday && marketStartedTime;
    const isRegularSession = tryIntraday && hour * 60 + minute < 15 * 60 + 45;
    const ttlMs = isRegularSession ? OPEN_CACHE_TTL_MS : CLOSED_CACHE_TTL_MS;
    const cacheControl = isRegularSession
      ? 'public, s-maxage=60, stale-while-revalidate=120'
      : 'public, s-maxage=300, stale-while-revalidate=600';

    let inflight = inflightSparklines.get(cacheKey);
    if (!inflight) {
      inflight = (async () => {
        const [token, instrumentKeyMap, previousTradingDateStr] = await Promise.all([
          getAccessToken().catch(() => ''),
          getInstrumentKeys(symbols),
          getPreviousTradingDate(),
        ]);

        const sparklinesMap: Record<string, number[]> = {};
        const itemsToFetch = symbols
          .map(sym => ({ symbol: sym, key: instrumentKeyMap.get(sym) }))
          .filter((item): item is { symbol: string; key: string } => !!item.key);

        await mapConcurrent(itemsToFetch, 8, async ({ symbol, key }) => {
          const points = await fetchCandlesForInstrument(key, token, previousTradingDateStr, tryIntraday);
          if (points.length > 0) {
            sparklinesMap[symbol] = points;
          }
        });

        if (sparklineCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = sparklineCache.keys().next().value;
          if (oldestKey) sparklineCache.delete(oldestKey);
        }
        sparklineCache.set(cacheKey, {
          data: sparklinesMap,
          timestamp: Date.now(),
          ttlMs,
        });

        return sparklinesMap;
      })().finally(() => {
        inflightSparklines.delete(cacheKey);
      });

      inflightSparklines.set(cacheKey, inflight);
    }

    const sparklinesMap = await inflight;

    return NextResponse.json({
      status: 'success',
      sparklines: sparklinesMap,
      cached: false,
    }, {
      headers: {
        'Cache-Control': cacheControl,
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
