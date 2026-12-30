import { marketMood, type MarketMood } from './market-mood';
import { todayISTYmd } from './tz';
import type { OHLC } from './upstox/types';
import type { MarketHealthPoint } from '@/app/actions/market-breadth';

export const MOOD_TTL = 90_000;
export const NIFTY_KEY = 'NSE_INDEX|Nifty 50';
export const EWMA_LAMBDA = 0.94;
export type MoodReading = MarketMood & {
  status: 'confirmed' | 'live' | 'delayed' | 'awaiting';
  asOf?: number;
  nifty?: number;
};

type Candle = { close: number; high: number; low: number };
export function rollingStock(key: string, candles: Candle[]) {
  const sum = (n: number) => candles.slice(-n).reduce((total, c) => total + c.close, 0);
  const window = candles.slice(-251);
  const lows = window.map(c => c.low).filter(v => v > 0);
  return {
    key, sum19: sum(19), sum49: sum(49), sum199: sum(199),
    high: window.length === 251 ? Math.max(...window.map(c => c.high)) : 0,
    low: window.length === 251 && lows.length ? Math.min(...lows) : 0,
  };
}

export type MoodSnapshot = {
  date: string;
  stocks: ReturnType<typeof rollingStock>[];
  history: MarketHealthPoint[];
  closes: number[];
  prevClose?: number;
  prevEwmaVar?: number;
};

// Match the screener's treatment of repeated index closes and sample variance.
export function niftyVolatility(closes: number[]) {
  const returns: number[] = [];
  let previous = 0;
  for (const close of closes) {
    if (!(close > 0) || close === previous) continue;
    if (previous) returns.push((close - previous) / previous);
    previous = close;
  }
  if (returns.length < 20) return undefined;
  const last = returns.slice(-20);
  const mean = last.reduce((a, b) => a + b, 0) / 20;
  const variance = last.reduce((a, b) => a + (b - mean) ** 2, 0) / 19;
  return Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
}

function annualizeVol(variance: number) {
  return Number((Math.sqrt(variance * 252) * 100).toFixed(2));
}

/**
 * RiskMetrics EWMA annualized volatility state (lambda = 0.94).
 * Seeds variance from the mean of the first 20 squared non-zero returns,
 * then updates v_t = lambda * v_{t-1} + (1 - lambda) * r_t^2.
 */
export function ewmaVolatilityState(closes: number[], lambda = EWMA_LAMBDA) {
  const seed: number[] = [];
  let previous = 0;
  let variance: number | undefined;
  for (const close of closes) {
    if (!(close > 0) || close === previous) continue;
    if (previous) {
      const r = (close - previous) / previous;
      if (variance === undefined) {
        seed.push(r * r);
        if (seed.length === 20) variance = seed.reduce((a, b) => a + b, 0) / 20;
      } else {
        variance = lambda * variance + (1 - lambda) * r * r;
      }
    }
    previous = close;
  }
  if (variance === undefined) return undefined;
  return { vol: annualizeVol(variance), variance, prevClose: previous };
}

export function stepEwmaVolatility(
  prevClose: number,
  prevVar: number,
  close: number,
  lambda = EWMA_LAMBDA,
) {
  if (!(prevClose > 0) || !(close > 0) || !Number.isFinite(prevVar) || prevVar < 0) return undefined;
  const nextVar = close === prevClose
    ? prevVar
    : lambda * prevVar + (1 - lambda) * ((close - prevClose) / prevClose) ** 2;
  return { vol: annualizeVol(nextVar), variance: nextVar };
}

// Historical rows predating the EWMA volatility column need the same enrichment
// for both the confirmed chart and its provisional extension.
export function fillMoodVolatility(history: MarketHealthPoint[], index: Map<string, number>) {
  const closes: number[] = [];
  const seed: number[] = [];
  const vol20ByDate = new Map<string, number | undefined>();
  const ewmaByDate = new Map<string, number | undefined>();
  let previous = 0;
  let variance: number | undefined;

  for (const date of [...index.keys()].sort()) {
    const close = index.get(date)!;
    if (close > 0 && close !== previous) {
      closes.push(close);
      if (closes.length > 21) closes.shift();
      if (previous) {
        const r = (close - previous) / previous;
        if (variance === undefined) {
          seed.push(r * r);
          if (seed.length === 20) variance = seed.reduce((a, b) => a + b, 0) / 20;
        } else {
          variance = EWMA_LAMBDA * variance + (1 - EWMA_LAMBDA) * r * r;
        }
      }
      previous = close;
    }
    vol20ByDate.set(date, niftyVolatility(closes));
    ewmaByDate.set(date, variance !== undefined ? annualizeVol(variance) : undefined);
  }
  return history.map(h => {
    const hasVol20 = Number.isFinite(h.niftyVol20d);
    const hasEwma = Number.isFinite(h.niftyVolEwma94);
    if (hasVol20 && hasEwma) return h;
    return {
      ...h,
      ...(hasVol20 ? {} : { niftyVol20d: vol20ByDate.get(h.date) }),
      ...(hasEwma ? {} : { niftyVolEwma94: ewmaByDate.get(h.date) }),
    };
  });
}

function currentPrice(q: OHLC | undefined, date: string, now: number) {
  // Daily ts identifies the candle's session. Request time measures snapshot age.
  if (!q?.ts || !Number.isFinite(Number(q.ts))) return;
  const ts = Number(q.ts);
  const time = new Date(ts < 1e12 ? ts * 1000 : ts);
  if (!Number.isFinite(time.getTime()) || time.getTime() > now || todayISTYmd(time) !== date) return;
  const price = q.last_price ?? q.close;
  if ([price, q.high, q.low].every(v => v > 0 && Number.isFinite(v)) && q.high >= q.low) return price;
}

export function liveMood(snapshot: MoodSnapshot, quotes: Map<string, OHLC>, asOf: number, now: number): MoodReading | null {
  const date = todayISTYmd(new Date(now));
  const nifty = currentPrice(quotes.get(NIFTY_KEY), date, now);
  if (!nifty || snapshot.date >= date || now < asOf || now - asOf > MOOD_TTL ||
      todayISTYmd(new Date(asOf)) !== date) return null;
  const ewma = snapshot.prevClose !== undefined && snapshot.prevEwmaVar !== undefined
    ? stepEwmaVolatility(snapshot.prevClose, snapshot.prevEwmaVar, nifty)
    : ewmaVolatilityState([...snapshot.closes, nifty]);
  if (!ewma) return null;
  const niftyVolEwma94 = ewma.vol;
  const niftyVol20d = niftyVolatility([...snapshot.closes, nifty]);

  let total = 0, above20 = 0, above50 = 0, above200 = 0, tracked = 0, high = 0, low = 0;
  for (const s of snapshot.stocks) {
    const q = quotes.get(s.key);
    const price = currentPrice(q, date, now);
    if (!q || !price) continue;
    total++;
    if (price >= (s.sum19 + price) / 20) above20++;
    if (price >= (s.sum49 + price) / 50) above50++;
    if (price >= (s.sum199 + price) / 200) above200++;
    if (s.high > 0 && s.low > 0) {
      tracked++;
      if (price >= 0.9 * Math.max(s.high, q.high, price)) high++;
      if (price <= 1.1 * Math.min(s.low, q.low, price)) low++;
    }
  }
  if (total < 500 || total < 0.9 * snapshot.stocks.length || !tracked) return null;
  const pct = (n: number, count = total) => Number((n / count * 100).toFixed(1));
  const pctNear52wHigh = pct(high, tracked), pctNear52wLow = pct(low, tracked);
  const point = {
    date, totalStocks: total, pctAbove20Dma: pct(above20), pctAbove50Dma: pct(above50),
    pctAbove200Dma: pct(above200), pctNear52wHigh, pctNear52wLow,
    niftyVolEwma94,
    ...(niftyVol20d !== undefined ? { niftyVol20d } : {}),
    netNhNl52w: Number((pctNear52wHigh - pctNear52wLow).toFixed(2)),
  };
  const prior = snapshot.history.filter(h => h.date <= snapshot.date);
  const result = marketMood([...prior, point], date);
  return result?.date === date ? { ...result, status: 'live', asOf, nifty } : null;
}

export function moodStatus(reading: MoodReading, open: boolean, now: number): MoodReading['status'] {
  if (!reading.asOf) return open ? 'delayed' : 'confirmed';
  if (!open) return 'awaiting';
  if (reading.status === 'delayed') return 'delayed';
  return now - reading.asOf > MOOD_TTL ? 'delayed' : 'live';
}
