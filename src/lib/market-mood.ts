import type { MarketHealthPoint } from '@/app/actions/market-breadth';
import { utcMidnightOfISTDate, todayISTYmd } from './tz';

type MoodInput = Omit<MarketHealthPoint, 'pctAbove100Dma' | 'pctNearAth10' | 'pctNearAth20' | 'pctNearAth30'>;

const WINDOW = 252;
const EMA_SPAN = 5;
const EMA_ALPHA = 2 / (EMA_SPAN + 1);
const MIN_STOCKS = 500;
const SLOPE_LOOKBACK = 5;
const SLOPE_THRESHOLD = 3;

export const FORMULA_VERSION = 'v4_ewma94_50_30_20' as const;

// Match the session counts used by market health history.
export const moodPeriods = { '3M': 63, '1Y': 250, '3Y': 750, '5Y': 1250 } as const;

// Reserve 30 additional sessions for EMA-5 to settle before the first chart point.
export const MOOD_HISTORY_SIZE = WINDOW + moodPeriods['5Y'] + 30;

// Regime labels validated across 2003–2026 (low MMI = risk-off, high MMI = risk-on).
export const moodZones = [
  { min: 0, max: 20, name: 'Risk-Off' },
  { min: 21, max: 39, name: 'Cautious' },
  { min: 40, max: 60, name: 'Neutral' },
  { min: 61, max: 79, name: 'Bullish' },
  { min: 80, max: 100, name: 'Risk-On' },
] as const;

export type MoodZone = (typeof moodZones)[number]['name'];
export type MoodDirection = 'rising' | 'stabilizing' | 'falling';

export function moodZone(score: number): MoodZone {
  return moodZones.find(zone => score <= zone.max)!.name;
}

// Midrank gives a flat series a relative score of 50. Never include today's
// observation in its reference distribution.
function percentile(values: number[], current: number) {
  return 100 * values.reduce((n, v) => n + (v < current ? 1 : v === current ? 0.5 : 0), 0) / values.length;
}

function clamp100(value: number) {
  return Math.max(0, Math.min(100, value));
}

function slopeDirection(delta: number): MoodDirection {
  if (delta > SLOPE_THRESHOLD) return 'rising';
  if (delta < -SLOPE_THRESHOLD) return 'falling';
  return 'stabilizing';
}

function hasValidV4Inputs(p: MoodInput): p is MoodInput & {
  netNhNl52w: number;
  niftyVolEwma94: number;
} {
  return (
    [p.pctAbove20Dma, p.pctAbove50Dma, p.pctAbove200Dma].every(
      v => Number.isFinite(v) && v >= 0 && v <= 100,
    ) &&
    typeof p.netNhNl52w === 'number' &&
    Number.isFinite(p.netNhNl52w) &&
    p.netNhNl52w >= -100 &&
    p.netNhNl52w <= 100 &&
    typeof p.niftyVolEwma94 === 'number' &&
    Number.isFinite(p.niftyVolEwma94) &&
    p.niftyVolEwma94 >= 0
  );
}

/**
 * Compute Market Mood Indicator using the v4_ewma94_50_30_20 formula:
 *
 *   B_t           = mean(% > 20 DMA, % > 50 DMA, % > 200 DMA)
 *   nhNlRank_t    = rank_252(pctNear52wHigh - pctNear52wLow)
 *   volCalmRank_t = 100 - rank_252(Nifty 50 EWMA lambda=0.94 annualized vol)
 *   raw_t         = 0.50 * B_t + 0.30 * nhNlRank_t + 0.20 * volCalmRank_t
 *   MMI_t         = round(EMA_5(raw)_t)
 *
 * Replaces 20d boxcar vol (cliff jump when large moves age out) with RiskMetrics
 * EWMA-94 volatility and raises breadth weight to catch 9/9 major 2003-2026 bottoms.
 */
export function marketMood(history: MoodInput[], today = todayISTYmd()) {
  const daily = new Map<string, MoodInput & { netNhNl52w: number; niftyVolEwma94: number }>();
  for (const p of history) {
    if (!/^\d{4}-\d\d-\d\d$/.test(p.date) || p.date > today) continue;
    const date = utcMidnightOfISTDate(p.date);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== p.date) continue;
    if (!Number.isInteger(p.totalStocks) || p.totalStocks < MIN_STOCKS) continue;
    if (!hasValidV4Inputs(p)) continue;
    daily.set(p.date, p);
  }
  const rows = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length <= WINDOW) return null;

  const recent = rows.slice(-MOOD_HISTORY_SIZE);

  let prevEma: number | null = null;
  const allSeries = recent.slice(WINDOW).map((p, i) => {
    const prior = recent.slice(i, i + WINDOW);
    const participation = (p.pctAbove20Dma + p.pctAbove50Dma + p.pctAbove200Dma) / 3;
    const nhNlRank = percentile(prior.map(d => d.netNhNl52w), p.netNhNl52w);
    const volCalmRank = 100 - percentile(prior.map(d => d.niftyVolEwma94), p.niftyVolEwma94);
    const raw = 0.50 * participation + 0.30 * nhNlRank + 0.20 * volCalmRank;
    const smoothed: number = prevEma === null ? raw : EMA_ALPHA * raw + (1 - EMA_ALPHA) * prevEma;
    prevEma = smoothed;
    const score = Math.round(clamp100(smoothed));
    return {
      date: p.date,
      score,
      raw: smoothed,
      participation,
      nhNlRank,
      volCalmRank,
    };
  });

  const series = allSeries.slice(-moodPeriods['5Y']);
  const latest = series[series.length - 1];
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const day = rows[rows.length - 1];
  const coverage = rows.slice(-WINDOW - 1, -1).map(p => p.totalStocks);
  const prior5 = series.length > SLOPE_LOOKBACK ? series[series.length - 1 - SLOPE_LOOKBACK] : null;
  const delta5d = prior5 ? latest.score - prior5.score : null;
  const direction: MoodDirection | null = delta5d !== null ? slopeDirection(delta5d) : null;

  return {
    formulaVersion: FORMULA_VERSION,
    minCoverage: Math.min(...coverage),
    maxCoverage: Math.max(...coverage),
    ...latest,
    prevScore: prev ? prev.score : null,
    prevRaw: prev ? prev.raw : null,
    delta5d,
    direction,
    stocks: day.totalStocks,
    near52wHigh: day.pctNear52wHigh ?? null,
    near52wLow: day.pctNear52wLow ?? null,
    netNhNl52w: day.netNhNl52w,
    niftyVolEwma94: day.niftyVolEwma94,
    niftyVol20d: day.niftyVol20d ?? null,
    stale: utcMidnightOfISTDate(today).getTime() - utcMidnightOfISTDate(day.date).getTime() > 4 * 86400000,
    trend: series.map(({ date, score }) => ({ date, score })),
  };
}

export type MarketMood = NonNullable<ReturnType<typeof marketMood>>;

type MoodPoint = MarketMood['trend'][number];

export function moodScale(rows: MoodPoint[]) {
  const scores = rows.map(row => row.score);
  const low = Math.min(...scores);
  const high = Math.max(...scores);
  const padding = Math.max(3, (high - low) * 0.08);
  const min = Math.max(0, Math.floor(low - padding));
  const max = Math.min(100, Math.ceil(high + padding));
  const step = [1, 2, 5, 10, 20].find(n => (max - min) <= n * 6) ?? 20;
  const ticks = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max; tick += step) ticks.push(tick);

  // Percentage from the top of the plot, clipping off-screen regime boundaries.
  const top = (score: number) => clamp100(100 * (max - score) / (max - min));
  return { ticks, top };
}

export function moodComparison(a: MoodPoint, b: MoodPoint, closes: Record<string, number>) {
  const [start, finish] = a.date <= b.date ? [a, b] : [b, a];
  const first = closes[start.date];
  const last = closes[finish.date];
  const valid = [first, last].every(price => Number.isFinite(price) && price > 0);
  return {
    start,
    finish,
    points: finish.score - start.score,
    nifty: valid ? { points: last - first, percent: (last - first) / first * 100 } : null,
  };
}
