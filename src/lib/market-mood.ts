import type { MarketHealthPoint } from '@/app/actions/market-breadth';
import { utcMidnightOfISTDate, todayISTYmd } from './tz';

const WINDOW = 120;
const MIN_STOCKS = 500;

// Match the session counts used by market health history.
export const moodPeriods = { '30D': 30, '90D': 90, '6M': 125, '1Y': 250 } as const;

export const moodZones = [
  { min: 0, max: 20, name: 'Oversold' },
  { min: 21, max: 39, name: 'Value zone' },
  { min: 40, max: 60, name: 'Neutral' },
  { min: 61, max: 79, name: 'Elevated' },
  { min: 80, max: 100, name: 'Overheated' },
] as const;

export function moodZone(score: number) {
  return moodZones.find(zone => score <= zone.max)!.name;
}

// The source reports tenths of a percent. Rank integer sums so that
// equivalent breadth readings always tie, even with different components.
function breadthSum(p: MarketHealthPoint) {
  return Math.round(10 * (p.pctAbove20Dma + p.pctAbove50Dma + p.pctAbove200Dma));
}

// Midrank gives a flat series a relative score of 50. Never include today's
// observation in its reference distribution.
function percentile(values: number[], current: number) {
  return 100 * values.reduce((n, v) => n + (v < current ? 1 : v === current ? 0.5 : 0), 0) / values.length;
}

export function marketMood(history: MarketHealthPoint[], today = todayISTYmd()) {
  const daily = new Map<string, MarketHealthPoint>();
  for (const p of history) {
    if (!/^\d{4}-\d\d-\d\d$/.test(p.date) || p.date > today) continue;
    const date = utcMidnightOfISTDate(p.date);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== p.date) continue;
    if (!Number.isInteger(p.totalStocks) || p.totalStocks < MIN_STOCKS) continue;
    if (![p.pctAbove20Dma, p.pctAbove50Dma, p.pctAbove200Dma, p.pctNearAth10]
      .every(v => Number.isFinite(v) && v >= 0 && v <= 100)) continue;
    daily.set(p.date, p);
  }
  const rows = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length <= WINDOW) return null;

  // Keep the warm-up separate so it never consumes the displayed year.
  const recent = rows.slice(-(WINDOW + moodPeriods['1Y']));
  const series = recent.slice(WINDOW).map((p, i) => {
    const prior = recent.slice(i, i + WINDOW);
    const sum = breadthSum(p);
    const participation = sum / 30;
    const breadthRank = percentile(prior.map(breadthSum), sum);
    const highsRank = percentile(prior.map(d => d.pctNearAth10), p.pctNearAth10);
    const score = Math.round(0.5 * participation + 0.25 * (breadthRank + highsRank));
    return { date: p.date, score, participation, breadthRank, highsRank };
  });
  const latest = series[series.length - 1];
  const day = rows[rows.length - 1];
  const coverage = rows.slice(-WINDOW - 1, -1).map(p => p.totalStocks);
  return {
    minCoverage: Math.min(...coverage), maxCoverage: Math.max(...coverage),
    ...latest, stocks: day.totalStocks, nearHighs: day.pctNearAth10,
    stale: utcMidnightOfISTDate(today).getTime() - utcMidnightOfISTDate(day.date).getTime() > 4 * 86400000,
    trend: series.map(({ date, score }) => ({ date, score })),
  };
}

export type MarketMood = NonNullable<ReturnType<typeof marketMood>>;

type MoodPoint = MarketMood['trend'][number];

export function moodComparison(a: MoodPoint, b: MoodPoint, closes: Record<string, number>) {
  const [start, finish] = a.date <= b.date ? [a, b] : [b, a];
  const first = closes[start.date];
  const last = closes[finish.date];
  const valid = [first, last].every(price => Number.isFinite(price) && price > 0);
  return {
    start, finish,
    points: finish.score - start.score,
    nifty: valid ? { points: last - first, percent: (last - first) / first * 100 } : null,
  };
}
