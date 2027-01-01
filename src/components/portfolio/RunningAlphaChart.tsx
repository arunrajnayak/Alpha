'use client';

import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import {
  ComposedChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { format, subMonths, subYears, startOfYear, parseISO } from 'date-fns';
import { getEvenMonthTicks } from '@/lib/chart-ticks';
import { todayISTYmd } from '@/lib/tz';
import { useState, useMemo, memo } from 'react';
import { motion } from 'motion/react';
import { Scale, TrendingDown, TrendingUp } from 'lucide-react';
import AnimatedNumber from '@/components/ui/AnimatedNumber';

// ─── Types ───────────────────────────────────────────────────────────────────

export type RunningAlphaDataPoint = {
  date: Date | string;
  portfolioNAV: number;
  niftyNAV: number | null;
  nifty500Momentum50NAV: number | null;
  [key: string]: unknown;
};

type DateRange = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL';

interface RunningAlphaChartProps {
  data: RunningAlphaDataPoint[];
}

// ─── Series Configuration ─────────────────────────────────────────────────────

const SERIES_CONFIG = [
  {
    key: 'alphaNifty' as const,
    label: 'vs Nifty 50',
    color: 'var(--accent-violet)', // violet-500
    gradientId: 'gradient-alpha-nifty',
    benchKey: 'niftyReturn' as const,
    benchLabel: 'Nifty 50',
  },
  {
    key: 'alphaN500M50' as const,
    label: 'vs N500M50',
    color: 'var(--info)', // cyan-500
    gradientId: 'gradient-alpha-n500m50',
    benchKey: 'n500m50Return' as const,
    benchLabel: 'N500M50',
  },
] as const;

type SeriesKey = (typeof SERIES_CONFIG)[number]['key'];

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

const CustomTooltip = memo(function CustomTooltip({
  active,
  payload,
  label,
  visible,
}: {
  active?: boolean;
  payload?: any[];
  label?: string;
  visible: Record<SeriesKey, boolean>;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const dataPoint = payload[0]?.payload;
  if (!dataPoint) return null;

  const formattedDate = label
    ? (() => {
        try {
          return format(parseISO(label), 'd MMM yyyy');
        } catch {
          return label;
        }
      })()
    : '';

  return (
    <div className="bg-card-alt/95 backdrop-blur-md border border-border rounded-lg px-2.5 py-2 shadow-2xl min-w-[165px]">
      <p className="text-[10px] font-medium text-muted-foreground mb-1.5 pb-1 border-b border-border-subtle">
        {formattedDate}
      </p>

      {/* Portfolio return in selected timeframe */}
      <div className="flex justify-between items-center gap-3 text-[11px] mb-1.5">
        <span className="text-muted-foreground font-medium">Portfolio</span>
        <span
          className={`font-mono font-bold tabular-nums ${
            (dataPoint.pfReturn ?? 0) >= 0 ? 'text-gain' : 'text-negative-text'
          }`}
        >
          {dataPoint.pfReturn != null
            ? `${dataPoint.pfReturn >= 0 ? '+' : ''}${dataPoint.pfReturn.toFixed(2)}%`
            : '—'}
        </span>
      </div>

      <div className="flex flex-col gap-1 pt-1 border-t border-border-subtle">
        {SERIES_CONFIG.map((s) => {
          if (!visible[s.key]) return null;
          const alphaVal = dataPoint[s.key] as number | null;
          const benchReturn = dataPoint[s.benchKey] as number | null;
          if (alphaVal == null) return null;
          const isPos = alphaVal >= 0;

          return (
            <div key={s.key} className="flex flex-col leading-tight">
              <div className="flex justify-between items-center gap-3 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="font-semibold text-foreground">{s.label}</span>
                </div>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    isPos ? 'text-gain' : 'text-negative-text'
                  }`}
                >
                  {isPos ? '+' : ''}
                  {alphaVal.toFixed(2)}%
                </span>
              </div>
              <div className="text-[10px] text-dim pl-3 tabular-nums">
                {s.benchLabel}:{' '}
                {benchReturn != null
                  ? `${benchReturn >= 0 ? '+' : ''}${benchReturn.toFixed(2)}%`
                  : '—'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

// ─── Component ────────────────────────────────────────────────────────────────

export default function RunningAlphaChart({ data }: RunningAlphaChartProps) {
  const [dateRange, setDateRange] = useState<DateRange>('ALL');
  const [hoveredSeries, setHoveredSeries] = useState<SeriesKey | null>(null);
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({
    alphaNifty: true,
    alphaN500M50: true,
  });

  // Filter data based on selected date range
  const filteredData = useMemo(() => {
    if (!data || data.length === 0) return [];

    const now = parseISO(todayISTYmd());
    let startDate: Date;
    const endDate: Date = now;

    switch (dateRange) {
      case '1M':
        startDate = subMonths(now, 1);
        break;
      case '3M':
        startDate = subMonths(now, 3);
        break;
      case '6M':
        startDate = subMonths(now, 6);
        break;
      case 'YTD':
        startDate = startOfYear(now);
        break;
      case '1Y':
        startDate = subYears(now, 1);
        break;
      case 'ALL':
      default:
        return data;
    }

    const startYmd = format(startDate, 'yyyy-MM-dd');
    const endYmd = format(endDate, 'yyyy-MM-dd');

    // Include the last trading day close strictly before startYmd so the first
    // day in range (e.g. Jan 1 for YTD) is measured against prior period close (e.g. Dec 31).
    let anchor: RunningAlphaDataPoint | undefined;
    const inRange: RunningAlphaDataPoint[] = [];
    for (const d of data) {
      const ymd = todayISTYmd(new Date(d.date));
      if (ymd < startYmd) {
        anchor = d;
      } else if (ymd <= endYmd) {
        inRange.push(d);
      }
    }

    return anchor ? [anchor, ...inRange] : inRange;
  }, [data, dateRange]);

  // Compute cumulative running alpha relative to base point of the filtered window
  const chartData = useMemo(() => {
    if (!filteredData || filteredData.length === 0) return [];

    const basePortfolio = filteredData[0]?.portfolioNAV;
    const baseNifty = filteredData.find((d) => d.niftyNAV != null)?.niftyNAV;
    const baseN500M50 = filteredData.find((d) => d.nifty500Momentum50NAV != null)?.nifty500Momentum50NAV;

    return filteredData.map((d) => {
      const dateObj = typeof d.date === 'string' ? parseISO(d.date) : new Date(d.date);
      const dateStr = format(dateObj, 'yyyy-MM-dd');

      const pfReturn =
        basePortfolio && basePortfolio > 0 && d.portfolioNAV != null
          ? ((d.portfolioNAV / basePortfolio) - 1) * 100
          : null;

      const niftyReturn =
        baseNifty && baseNifty > 0 && d.niftyNAV != null
          ? ((d.niftyNAV / baseNifty) - 1) * 100
          : null;

      const n500m50Return =
        baseN500M50 && baseN500M50 > 0 && d.nifty500Momentum50NAV != null
          ? ((d.nifty500Momentum50NAV / baseN500M50) - 1) * 100
          : null;

      const alphaNifty =
        pfReturn != null && niftyReturn != null
          ? Number((pfReturn - niftyReturn).toFixed(2))
          : null;

      const alphaN500M50 =
        pfReturn != null && n500m50Return != null
          ? Number((pfReturn - n500m50Return).toFixed(2))
          : null;

      return {
        date: dateObj,
        dateStr,
        pfReturn,
        niftyReturn,
        n500m50Return,
        alphaNifty,
        alphaN500M50,
      };
    });
  }, [filteredData]);

  // Evenly spaced month-boundary ticks for X-axis
  const monthTicks = useMemo(() => getEvenMonthTicks(chartData), [chartData]);

  // Dynamic Y-axis domain including parity (0)
  const yDomain = useMemo(() => {
    if (chartData.length === 0) return [-5, 5];

    const vals: number[] = [];
    chartData.forEach((d) => {
      if (visible.alphaNifty && d.alphaNifty != null) vals.push(d.alphaNifty);
      if (visible.alphaN500M50 && d.alphaN500M50 != null) vals.push(d.alphaN500M50);
    });

    if (vals.length === 0) return [-5, 5];

    const min = Math.min(...vals, 0);
    const max = Math.max(...vals, 0);
    const span = Math.max(max - min, 2);
    const padding = Math.max(span * 0.12, 1);

    return [Math.floor(min - padding), Math.ceil(max + padding)];
  }, [chartData, visible]);

  // Latest running alpha values for the stat badges
  const latestPoint = chartData.length > 0 ? chartData[chartData.length - 1] : null;
  const latestAlphaNifty = latestPoint?.alphaNifty ?? null;
  const latestAlphaN500M50 = latestPoint?.alphaN500M50 ?? null;

  const handleDateRangeChange = (
    _event: React.MouseEvent<HTMLElement>,
    newRange: DateRange | null
  ) => {
    if (newRange !== null) {
      setDateRange(newRange);
    }
  };

  const toggleSeries = (key: SeriesKey) => {
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (!data || data.length === 0) {
    return (
      <div className="glass-card p-8 text-center min-h-[200px] flex flex-col items-center justify-center">
        <Scale className="size-9 text-disabled mb-4 block" aria-hidden />
        <p className="text-muted-foreground">No data to display</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col">
      {/* Header Row: Title, Latest Stats, Range Selector */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between mb-4 gap-4">
        {/* Left: Icon & Title */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center flex-shrink-0">
            <Scale className="text-brand-secondary-text size-[18px]" aria-hidden />
          </div>
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
            Running Alpha
          </span>
        </div>

        {/* Center: Live Alpha Badges */}
        <div className="flex flex-wrap items-center gap-2.5">
          {latestAlphaNifty != null && (
            <motion.div
              whileHover={{ scale: 1.02 }}
              className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 text-xs backdrop-blur-sm transition-colors ${
                latestAlphaNifty >= 0
                  ? 'bg-success/10 border-success/20 text-gain'
                  : 'bg-negative/10 border-negative/20 text-negative-text'
              }`}
            >
              <div
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: 'var(--accent-violet)' }}
              />
              <span className="text-muted-foreground font-medium">vs Nifty:</span>
              <span className="font-bold font-mono">
                <AnimatedNumber
                  value={Math.abs(latestAlphaNifty)}
                  prefix={latestAlphaNifty >= 0 ? '+' : '-'}
                  suffix="%"
                  decimals={2}
                />
              </span>
              {latestAlphaNifty >= 0 ? <TrendingUp className="size-2.5" aria-hidden /> : <TrendingDown className="size-2.5" aria-hidden />}
            </motion.div>
          )}

          {latestAlphaN500M50 != null && (
            <motion.div
              whileHover={{ scale: 1.02 }}
              className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 text-xs backdrop-blur-sm transition-colors ${
                latestAlphaN500M50 >= 0
                  ? 'bg-success/10 border-success/20 text-gain'
                  : 'bg-negative/10 border-negative/20 text-negative-text'
              }`}
            >
              <div
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: 'var(--info)' }}
              />
              <span className="text-muted-foreground font-medium">vs N500M50:</span>
              <span className="font-bold font-mono">
                <AnimatedNumber
                  value={Math.abs(latestAlphaN500M50)}
                  prefix={latestAlphaN500M50 >= 0 ? '+' : '-'}
                  suffix="%"
                  decimals={2}
                />
              </span>
              {latestAlphaN500M50 >= 0 ? <TrendingUp className="size-2.5" aria-hidden /> : <TrendingDown className="size-2.5" aria-hidden />}
            </motion.div>
          )}
        </div>

        {/* Right: Date Range Selector */}
        <SegmentedControl
          value={dateRange}
          exclusive
          onChange={handleDateRangeChange}
          size="small"
          aria-label="Date range"
        >
          {(['1M', '3M', '6M', 'YTD', '1Y', 'ALL'] as DateRange[]).map((r) => (
            <SegmentedOption key={r} value={r}>
              {r}
            </SegmentedOption>
          ))}
        </SegmentedControl>
      </div>

      {/* Chart */}
      <div className="h-[289px] md:h-[369px] w-full mt-2">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gradient-alpha-nifty" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--accent-violet)" stopOpacity={0.25} />
                <stop offset="95%" stopColor="var(--accent-violet)" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="gradient-alpha-n500m50" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--info)" stopOpacity={0.25} />
                <stop offset="95%" stopColor="var(--info)" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />

            <XAxis
              height={24}
              dataKey="dateStr"
              stroke="var(--dim)"
              tickFormatter={(v) => {
                try {
                  return format(
                    parseISO(v),
                    dateRange === '1M' || dateRange === '3M' ? 'd MMM' : "MMM ''yy"
                  );
                } catch {
                  return v;
                }
              }}
              ticks={monthTicks.length > 1 ? monthTicks : undefined}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              tickMargin={6}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
              interval="preserveStartEnd"
              minTickGap={36}
            />

            <YAxis width="auto"
              stroke="var(--dim)"
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              tickMargin={8}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`}
              domain={yDomain}
            />

            <Tooltip content={<CustomTooltip visible={visible} />} />

            {/* Parity (0% alpha) Reference Line */}
            <ReferenceLine
              y={0}
              stroke="color-mix(in srgb, var(--highlight) 25%, transparent)"
              strokeWidth={1}
              strokeDasharray="4 4"
              label={{
                value: 'Parity (0%)',
                fill: 'var(--muted-foreground)',
                fontSize: 10,
                position: 'right',
              }}
            />

            {/* Series 1: Alpha vs Nifty 50 */}
            {visible.alphaNifty && (
              <Area
                type="monotone"
                dataKey="alphaNifty"
                stroke="var(--accent-violet)"
                strokeWidth={hoveredSeries === 'alphaNifty' ? 3 : 2}
                strokeOpacity={hoveredSeries && hoveredSeries !== 'alphaNifty' ? 0.2 : 1}
                fill="url(#gradient-alpha-nifty)"
                isAnimationActive={true}
                animationDuration={850}
                animationBegin={180}
                animationEasing="ease-out"
                dot={false}
                activeDot={{ r: 5, fill: 'var(--accent-violet)', strokeWidth: 2, stroke: 'var(--highlight)' }}
              />
            )}

            {/* Series 2: Alpha vs N500M50 */}
            {visible.alphaN500M50 && (
              <Area
                type="monotone"
                dataKey="alphaN500M50"
                stroke="var(--info)"
                strokeWidth={hoveredSeries === 'alphaN500M50' ? 3 : 2}
                strokeOpacity={hoveredSeries && hoveredSeries !== 'alphaN500M50' ? 0.2 : 1}
                fill="url(#gradient-alpha-n500m50)"
                isAnimationActive={true}
                animationDuration={850}
                animationBegin={180}
                animationEasing="ease-out"
                dot={false}
                activeDot={{ r: 5, fill: 'var(--info)', strokeWidth: 2, stroke: 'var(--highlight)' }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Interactive Legend with toggle & hover effects */}
      <div className="chart-legend">
        {SERIES_CONFIG.map(({ key, label, color }) => {
          const isHidden = !visible[key];
          const isHovered = hoveredSeries === key;
          const isDimmed = hoveredSeries !== null && !isHovered;

          return (
            <motion.button
              key={key}
              whileTap={{ scale: 0.95 }}
              onClick={() => toggleSeries(key)}
              onMouseEnter={() => setHoveredSeries(key)}
              onMouseLeave={() => setHoveredSeries(null)}
              className={`
                flex items-center gap-2 py-1 px-3 rounded-lg transition-[opacity,transform,filter,background-color,border-color] duration-200 cursor-pointer
                ${isHidden ? 'opacity-40 grayscale bg-glass-fill' : 'bg-glass-fill hover:bg-highlight/10'}
                ${
                  isHovered
                    ? 'scale-105 opacity-100 ring-1 ring-highlight/20'
                    : isDimmed
                    ? 'opacity-30 blur-[0.5px]'
                    : 'opacity-85 hover:opacity-100'
                }
              `}
            >
              <span
                className="w-5 h-2 rounded-full shadow-sm"
                style={{ backgroundColor: color }}
              />
              <span
                className={`text-[11px] font-semibold tracking-wide ${
                  isHidden ? 'text-dim line-through' : 'text-foreground'
                }`}
              >
                {label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
