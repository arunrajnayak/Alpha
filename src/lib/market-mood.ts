import type { MarketHealthPoint } from '@/app/actions/market-breadth';
import { utcMidnightOfISTDate, todayISTYmd } from './tz';

const WINDOW = 120;
const MIN_STOCKS = 500;

export function moodZone(score: number) {
  if (score <= 20) return 'Value zone';
  if (score < 40) return 'Cautious';
  if (score <= 60) return 'Neutral';
  if (score < 80) return 'Optimistic';
  return 'Overheated';
}

function breadth(p: MarketHealthPoint) {
  return (p.pctAbove20Dma + p.pctAbove50Dma + p.pctAbove200Dma) / 3;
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

  // Only the last 90 scores are sent to the panel and navigation.
  const recent = rows.slice(-(WINDOW + 90));
  const series = recent.slice(WINDOW).map((p, i) => {
    const prior = recent.slice(i, i + WINDOW);
    const participation = breadth(p);
    const breadthRank = percentile(prior.map(breadth), participation);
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
