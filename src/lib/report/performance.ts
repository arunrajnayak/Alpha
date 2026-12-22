import { buildPeriodWindows } from '@/lib/finance/contributors-calc';
import type { PeriodStockContributor } from '@/lib/types';
import type { MultiPeriodPerformance, WeeklyImpact } from './types';

interface Snapshot {
  date: Date;
  portfolioNAV: number;
  niftyNAV: number | null;
  nifty500Momentum50NAV: number | null;
}

function change(current: number | null, baseline: number | null) {
  return current == null || baseline == null || baseline === 0 ? null : (current / baseline - 1) * 100;
}

// Snapshots arrive newest first. A weekend/holiday cutoff uses the preceding close.
export function calculatePerformance(snapshots: Snapshot[]): MultiPeriodPerformance | null {
  const latest = snapshots[0];
  if (!latest) return null;
  const asOf = latest.date.toISOString().slice(0, 10);
  const windows = buildPeriodWindows(asOf, asOf, null);
  function returns(key: '7D' | '30D' | 'MTD' | 'YTD') {
    const cutoff = windows.find(w => w.key === key)?.baselineCutoffYmd;
    const base = cutoff ? snapshots.find(s => s.date.toISOString().slice(0, 10) <= cutoff) : null;
    return {
      portfolio: change(latest.portfolioNAV, base?.portfolioNAV ?? null),
      nifty50: change(latest.niftyNAV, base?.niftyNAV ?? null),
      n500Mom50: change(latest.nifty500Momentum50NAV, base?.nifty500Momentum50NAV ?? null),
    };
  }
  return { asOf, oneWeek: returns('7D'), oneMonth: returns('30D'), mtd: returns('MTD'), ytd: returns('YTD') };
}

export function weeklyImpact(asOf: string, stocks: Pick<PeriodStockContributor, 'symbol' | 'pnl' | 'portfolioImpactPct'>[]): WeeklyImpact {
  const ranked = [...stocks].sort((a, b) => b.pnl - a.pnl);
  const gains = ranked.filter(s => s.pnl > 0).slice(0, 2);
  const losses = ranked.filter(s => s.pnl < 0).reverse().slice(0, 2);
  return {
    asOf,
    stocks: [...gains, ...losses].map(({ symbol, pnl, portfolioImpactPct }) => ({
      symbol, gain: pnl > 0, points: Math.abs(portfolioImpactPct),
    })),
  };
}
