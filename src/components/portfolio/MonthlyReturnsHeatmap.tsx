'use client';

import { CalendarDays, Table } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import { getYear, getMonth } from 'date-fns';
import { toYmdFast } from '@/lib/chart-ticks';

type SnapshotDataPoint = {
  date: Date | string;
  dailyPnL?: number | null;
  dailyReturn?: number | null;
  portfolioNAV?: number;
  niftyNAV?: number | null;
  nifty500Momentum50NAV?: number | null;
};

type ChartDataPoint = {
  date: Date | string;
  portfolioNAV: number;
  niftyNAV?: number | null;
  nifty500Momentum50NAV?: number | null;
};

type ViewMode = 'returns' | 'alpha-nifty' | 'alpha-momentum';

interface MonthlyReturnsHeatmapProps {
  data: SnapshotDataPoint[];
  monthlySnapshots?: { date: Date | string; monthlyReturn?: number | null }[];
  chartData?: ChartDataPoint[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const VIEW_OPTIONS: { key: ViewMode; label: string }[] = [
  { key: 'returns', label: 'Monthly Returns' },
  { key: 'alpha-nifty', label: 'vs Nifty' },
  { key: 'alpha-momentum', label: 'vs N500M50' },
];

// Helper to format percentage
function formatPercentage(val: number): string {
  const percentage = val * 100;
  const sign = percentage >= 0 ? '+' : '';
  return `${sign}${percentage.toFixed(2)}%`;
}

function toYearMonthKey(date: Date | string): { year: number; month: number; key: string } {
  const ymd = toYmdFast(date);
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(5, 7)) - 1;
  return { year, month, key: `${year}-${month}` };
}

/**
 * Compute monthly returns from daily NAV data.
 * Compounds daily returns (NAV_t / NAV_{t-1} - 1) to accurately capture
 * month-over-month performance, including the first day of each month.
 */
function computeMonthlyReturnsFromNAV(
  chartData: ChartDataPoint[],
  navKey: 'portfolioNAV' | 'niftyNAV' | 'nifty500Momentum50NAV'
): Map<string, number> {
  const returns = new Map<string, number>();
  const monthlyCompounded = new Map<string, number>();

  let prevNav: number | null = null;

  // chartData is assumed to be sorted by date ascending
  for (const d of chartData) {
    const nav = d[navKey];
    if (nav == null || nav === 0) continue;

    if (prevNav !== null && prevNav !== 0) {
      const dailyReturn = (nav / prevNav) - 1;
      const { key } = toYearMonthKey(d.date);

      const current = monthlyCompounded.get(key) ?? 1.0;
      monthlyCompounded.set(key, current * (1 + dailyReturn));
    }

    prevNav = nav;
  }

  monthlyCompounded.forEach((compounded, key) => {
    returns.set(key, compounded - 1);
  });

  return returns;
}

export default function MonthlyReturnsHeatmap({ data, monthlySnapshots, chartData }: MonthlyReturnsHeatmapProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('returns');

  // Support passing a single `data` array with portfolioNAV (avoids duplicate prop passing)
  const navSeries = useMemo<ChartDataPoint[]>(() => {
    if (chartData && chartData.length > 0) return chartData;
    if (data && data.length > 0 && typeof data[0].portfolioNAV === 'number') {
      return data as ChartDataPoint[];
    }
    return [];
  }, [chartData, data]);

  // Compute portfolio monthly returns from daily NAV when available
  // so every month (and YTD/annual totals) uses the exact prior month-end close
  // and stays in lockstep with EquityCurve & index alpha comparisons.
  const portfolioHeatmapData = useMemo(() => {
    // 1. Prefer NAV-derived monthly returns (identical to index calculation)
    const navMonthlyMap = navSeries.length > 0
      ? computeMonthlyReturnsFromNAV(navSeries, 'portfolioNAV')
      : new Map<string, number>();

    // 2. Fallback snapshot map (used only if navSeries is unavailable)
    const snapshotMap = new Map<string, number>();
    if (monthlySnapshots) {
      for (const s of monthlySnapshots) {
        const { key } = toYearMonthKey(s.date);
        snapshotMap.set(key, s.monthlyReturn || 0);
      }
    }

    // 3. Identify years and months that need daily compounding (only when neither map covers them)
    const yearsMap = new Map<number, Map<number, number[]>>(); // Year -> Month -> Daily Returns[]
    if (data && navMonthlyMap.size === 0 && snapshotMap.size === 0) {
      for (const d of data) {
        const date = new Date(d.date);
        const year = getYear(date);
        const month = getMonth(date);
        const ret = d.dailyReturn ?? 0;

        let monthMap = yearsMap.get(year);
        if (!monthMap) {
          monthMap = new Map<number, number[]>();
          yearsMap.set(year, monthMap);
        }
        let arr = monthMap.get(month);
        if (!arr) {
          arr = [];
          monthMap.set(month, arr);
        }
        arr.push(ret);
      }
    }

    if (yearsMap.size === 0 && snapshotMap.size === 0 && navMonthlyMap.size === 0) return null;

    // 4. Calculate monthly and yearly returns
    const result = {
      years: [] as number[],
      monthlyReturns: new Map<string, number>(), // "year-month" -> return
      yearlyReturns: new Map<number, number>(), // year -> return
      maxGain: 0.05,
      maxLoss: -0.05
    };

    const allYears = new Set<number>(yearsMap.keys());
    if (monthlySnapshots) {
      for (const s of monthlySnapshots) {
        allYears.add(toYearMonthKey(s.date).year);
      }
    }
    navMonthlyMap.forEach((_, key) => {
      allYears.add(Number(key.slice(0, 4)));
    });

    const sortedYears = Array.from(allYears).sort((a, b) => b - a);
    result.years = sortedYears;

    let maxGain = 0;
    let maxLoss = 0;

    sortedYears.forEach(year => {
        let yearlyCompounded = 1.0;
        let hasYearlyData = false;

        for (let m = 0; m < 12; m++) {
            const key = `${year}-${m}`;
            let finalRet = 0;
            let hasMonthVal = false;

            if (navMonthlyMap.has(key)) {
                finalRet = navMonthlyMap.get(key)!;
                hasMonthVal = true;
                yearlyCompounded *= (1 + finalRet);
                hasYearlyData = true;
            } else if (snapshotMap.has(key)) {
                finalRet = snapshotMap.get(key)!;
                hasMonthVal = true;
                yearlyCompounded *= (1 + finalRet);
                hasYearlyData = true;
            } else {
                const monthMap = yearsMap.get(year);
                const dailyReturns = monthMap?.get(m);
                if (dailyReturns && dailyReturns.length > 0) {
                    const monthlyCompounded = dailyReturns.reduce((acc, r) => acc * (1 + r), 1.0);
                    finalRet = monthlyCompounded - 1;
                    hasMonthVal = true;
                    yearlyCompounded *= monthlyCompounded;
                    hasYearlyData = true;
                }
            }

            if (hasMonthVal) {
                result.monthlyReturns.set(key, finalRet);
                if (finalRet > maxGain) maxGain = finalRet;
                if (finalRet < maxLoss) maxLoss = finalRet;
            }
        }
        
        if (hasYearlyData) {
            result.yearlyReturns.set(year, yearlyCompounded - 1);
        }
    });

    result.maxGain = Math.max(maxGain, 0.05);
    result.maxLoss = Math.min(maxLoss, -0.05);

    return result;
  }, [data, monthlySnapshots, navSeries]);

  // Compute index monthly returns from NAV data
  const indexReturnsMap = useMemo(() => {
    if (navSeries.length === 0) return { nifty: new Map<string, number>(), momentum: new Map<string, number>() };
    return {
      nifty: computeMonthlyReturnsFromNAV(navSeries, 'niftyNAV'),
      momentum: computeMonthlyReturnsFromNAV(navSeries, 'nifty500Momentum50NAV'),
    };
  }, [navSeries]);

  // Compute alpha heatmap data
  const alphaHeatmapData = useMemo(() => {
    if (!portfolioHeatmapData) return null;
    if (viewMode === 'returns') return portfolioHeatmapData;

    const indexMap = viewMode === 'alpha-nifty' ? indexReturnsMap.nifty : indexReturnsMap.momentum;

    const result = {
      years: portfolioHeatmapData.years,
      monthlyReturns: new Map<string, number>(),
      yearlyReturns: new Map<number, number>(),
      maxGain: 0.05,
      maxLoss: -0.05,
    };

    let maxGain = 0;
    let maxLoss = 0;

    result.years.forEach(year => {
      let yearlyPortfolio = 1.0;
      let yearlyIndex = 1.0;
      let hasYearlyData = false;

      for (let m = 0; m < 12; m++) {
        const key = `${year}-${m}`;
        const portfolioRet = portfolioHeatmapData.monthlyReturns.get(key);
        const indexRet = indexMap.get(key);

        if (portfolioRet !== undefined) {
          // Alpha = portfolio return - index return
          const alpha = portfolioRet - (indexRet ?? 0);
          result.monthlyReturns.set(key, alpha);

          yearlyPortfolio *= (1 + portfolioRet);
          yearlyIndex *= (1 + (indexRet ?? 0));
          hasYearlyData = true;

          if (alpha > maxGain) maxGain = alpha;
          if (alpha < maxLoss) maxLoss = alpha;
        }
      }

      if (hasYearlyData) {
        // Yearly alpha = compounded portfolio return - compounded index return
        result.yearlyReturns.set(year, (yearlyPortfolio - 1) - (yearlyIndex - 1));
      }
    });

    result.maxGain = Math.max(maxGain, 0.05);
    result.maxLoss = Math.min(maxLoss, -0.05);

    return result;
  }, [portfolioHeatmapData, indexReturnsMap, viewMode]);

  const heatmapData = alphaHeatmapData;

  // Interpolate color based on value relative to min/max
  const getDynamicColor = (value: number) => {
    const { maxGain, maxLoss } = heatmapData || { maxGain: 0.05, maxLoss: -0.05 };
    
    if (value >= 0) {
      const intensity = Math.min(value / maxGain, 1.0);
      const r = Math.round(167 + (4 - 167) * intensity);
      const g = Math.round(243 + (120 - 243) * intensity);
      const b = Math.round(208 + (87 - 208) * intensity);
      return `rgb(${r}, ${g}, ${b})`;
    } else {
      const intensity = Math.min(Math.abs(value) / Math.abs(maxLoss), 1.0);
      const r = Math.round(254 + (185 - 254) * intensity);
      const g = Math.round(202 + (28 - 202) * intensity);
      const b = Math.round(202 + (28 - 202) * intensity);
      return `rgb(${r}, ${g}, ${b})`;
    }
  };

  // Text color contrast helper
  const getTextColor = (value: number) => {
    const { maxGain, maxLoss } = heatmapData || { maxGain: 0.05, maxLoss: -0.05 };
    const absVal = Math.abs(value);
    const max = value >= 0 ? maxGain : Math.abs(maxLoss);
    return (absVal / max) > 0.6 ? 'text-foreground' : 'text-card-alt';
  };

  if (!data || data.length === 0 || !heatmapData) {
    return (
      <div className="glass-card p-8 text-center animate-fade-in min-h-[200px] flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-glass-fill flex items-center justify-center mb-4">
          <CalendarDays className="size-6 text-disabled" />
        </div>
        <p className="text-subtle font-medium">No performance data available</p>
      </div>
    );
  }

  return (
    <div className="animate-fade-in-up w-full">
      {/* Header with toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-chart-8/20 to-chart-8/5 flex items-center justify-center">
            <Table className="size-[18px] text-chart-8-text" />
          </div>
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
            {viewMode === 'returns' ? 'Monthly Returns' : viewMode === 'alpha-nifty' ? 'Alpha vs Nifty 50' : 'Alpha vs N500 Momentum 50'}
          </span>
        </div>

        {/* Toggle buttons */}
        <SegmentedControl
          size="small"
          value={viewMode}
          aria-label="Monthly returns view"
          onChange={(_e, next) => {
            if (next) setViewMode(next as ViewMode);
          }}
        >
          {VIEW_OPTIONS.map((opt) => (
            <SegmentedOption key={opt.key} value={opt.key}>
              {opt.label}
            </SegmentedOption>
          ))}
        </SegmentedControl>
      </div>

      {/* Heatmap table */}
      <div className="overflow-x-auto scroll-fade-x scroll-fade-[12px] w-full">
        <table className="w-full table-fixed border-collapse min-w-[1000px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-card text-left py-2 md:py-3 px-1 md:px-2 text-[10px] md:text-xs font-semibold text-muted-foreground w-12 md:w-16">Year</th>
              {MONTHS.map(m => (
                <th key={m} className="text-center py-2 md:py-3 px-1 text-[10px] md:text-xs font-semibold text-muted-foreground">{m}</th>
              ))}
              <th className="text-center py-2 md:py-3 px-1 md:px-2 text-[10px] md:text-xs font-bold text-foreground w-20">Total</th>
            </tr>
          </thead>
          <tbody>
            {heatmapData.years.map(year => (
              <tr key={year} className="border-b border-border-subtle last:border-0 hover:bg-glass-fill transition-colors">
                <td className="sticky left-0 z-10 bg-card text-left py-4 px-1 md:px-2 text-sm font-bold text-subtle">{year}</td>
                {MONTHS.map((_, index) => {
                  const key = `${year}-${index}`;
                  const hasValue = heatmapData.monthlyReturns.has(key);
                  const val = heatmapData.monthlyReturns.get(key) ?? 0;
                  
                  return (
                    <td key={key} className="p-1">
                      {hasValue ? (
                        <div 
                          className={`w-full h-10 rounded flex items-center justify-center text-xs font-bold cursor-default transition-transform hover:scale-105 ${getTextColor(val)}`}
                          style={{ backgroundColor: getDynamicColor(val) }}
                          title={`${MONTHS[index]} ${year}: ${formatPercentage(val)}`}
                        >
                          <span style={{ textShadow: getTextColor(val) === 'text-foreground' ? '0 1px 2px var(--scrim)' : 'none' }}>
                            {formatPercentage(val)}
                          </span>
                        </div>
                      ) : (
                        <div className="w-full h-10 rounded bg-glass-fill flex items-center justify-center">
                          <span className="text-disabled text-[10px]">-</span>
                        </div>
                      )}
                    </td>
                  );
                })}
                <td className="p-1">
                  {heatmapData.yearlyReturns.has(year) && (
                    <div 
                      className={`w-full h-10 rounded flex items-center justify-center text-xs font-bold ${
                        (heatmapData.yearlyReturns.get(year) ?? 0) >= 0 ? 'text-gain bg-gain/10' : 'text-loss bg-loss/10'
                      }`}
                    >
                      {formatPercentage(heatmapData.yearlyReturns.get(year) ?? 0)}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
