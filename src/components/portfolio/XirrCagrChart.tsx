'use client';

import { ChartLine } from 'lucide-react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import {
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ComposedChart,
  ReferenceLine,
} from 'recharts';
import { format, subMonths, subYears, startOfYear, parseISO } from 'date-fns';
import { getEvenMonthTicks, toYmdFast } from '@/lib/chart-ticks';
import { useState, useMemo } from 'react';

type DataPoint = {
  date: Date | string;
  xirr: number | null | undefined;
  cagr: number | null | undefined;
};

type DateRange = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL';

const XIRR_COLOR = 'var(--success)';  // emerald-500
const CAGR_COLOR = 'var(--accent-violet)';  // violet-500

// Custom tooltip
function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-overlay/80 backdrop-blur-md border border-border rounded-xl p-3 shadow-xl">
      <p className="text-muted-foreground text-xs mb-2 font-medium">
        {label ? format(parseISO(label), 'd MMM yyyy') : ''}
      </p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: entry.color }} />
          <span className="text-subtle">{entry.name}:</span>
          <span className="font-semibold" style={{ color: entry.color }}>
            {entry.value != null ? `${(entry.value * 100).toFixed(2)}%` : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function XirrCagrChart({ data }: { data: DataPoint[] }) {
  const [dateRange, setDateRange] = useState<DateRange>('ALL');
  const [visibleXirr, setVisibleXirr] = useState(true);
  const [visibleCagr, setVisibleCagr] = useState(true);
  const [now] = useState(() => new Date());

  const filteredData = useMemo(() => {
    if (!data || data.length === 0) return [];

    // Filter out data points where both XIRR and CAGR are null/undefined to avoid Recharts domain auto-calc collapse
    const validData = data.filter(d => d.xirr != null || d.cagr != null);
    if (validData.length === 0) return [];

    let startDate: Date;

    switch (dateRange) {
      case '1M': startDate = subMonths(now, 1); break;
      case '3M': startDate = subMonths(now, 3); break;
      case '6M': startDate = subMonths(now, 6); break;
      case 'YTD': startDate = startOfYear(now); break;
      case '1Y': startDate = subYears(now, 1); break;
      case 'ALL':
      default:
        return validData;
    }

    return validData.filter(d => {
      const date = typeof d.date === 'string' ? parseISO(d.date) : new Date(d.date);
      return date >= startDate;
    });
  }, [data, dateRange, now]);

  const chartData = useMemo(() =>
    filteredData.map(d => ({
      ...d,
      dateStr: toYmdFast(d.date),
    })),
    [filteredData]
  );

  // Evenly spaced month ticks
  const monthTicks = useMemo(() => getEvenMonthTicks(chartData), [chartData]);

  const handleDateRangeChange = (_: React.MouseEvent<HTMLElement>, val: DateRange | null) => {
    if (val !== null) setDateRange(val);
  };

  // Check if we have any data at all
  const hasXirr = data.some(d => d.xirr != null);
  const hasCagr = data.some(d => d.cagr != null);

  if (!data || data.length === 0 || (!hasXirr && !hasCagr)) {
    return (
      <div className="glass-card p-8 text-center">
        <ChartLine className="size-4 text-4xl text-disabled mb-4 block" />
        <p className="text-muted-foreground text-sm">No XIRR / CAGR data yet.</p>
        <p className="text-dim text-xs mt-1">Run a full recalculation from Settings to backfill.</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col">
      {/* Header */}
      <div className="page-toolbar mb-4">
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-success/20 to-success/5 flex items-center justify-center">
            <ChartLine className="size-[18px] text-gain" />
          </div>
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">XIRR &amp; CAGR</span>
        </div>

        {/* Date Range Toggle */}
        <SegmentedControl
          value={dateRange}
          exclusive
          onChange={handleDateRangeChange}
          size="small"
          aria-label="Date range"
        >
          {(['1M', '3M', '6M', 'YTD', '1Y', 'ALL'] as DateRange[]).map(r => (
            <SegmentedOption key={r} value={r}>{r}</SegmentedOption>
          ))}
        </SegmentedControl>
      </div>

      {/* Chart */}
      <div className="h-[284px] md:h-[434px] w-full mt-4">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-dim">
            No XIRR / CAGR data recorded for the selected period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={chartData} margin={{ top: 10, right: 5, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="xirrGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={XIRR_COLOR} stopOpacity={0.15} />
                <stop offset="100%" stopColor={XIRR_COLOR} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="cagrGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CAGR_COLOR} stopOpacity={0.12} />
                <stop offset="100%" stopColor={CAGR_COLOR} stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />

            <XAxis
              height={24}
              dataKey="dateStr"
              stroke="var(--dim)"
              ticks={monthTicks}
              tickFormatter={v => format(parseISO(v), "MMM ''yy")}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              tickMargin={6}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
              interval="preserveStartEnd"
              minTickGap={36}
            />

            <YAxis
              stroke="var(--dim)"
              tickFormatter={v => `${(v * 100).toFixed(0)}%`}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              tickMargin={8}
              tickLine={false}
              axisLine={false}
              width="auto"
            />

            <Tooltip content={<CustomTooltip />} />

            <ReferenceLine y={0} stroke="var(--input)" strokeDasharray="4 4" />

            {visibleXirr && (
              <Line
                type="monotone"
                dataKey="xirr"
                name="XIRR"
                stroke={XIRR_COLOR}
                strokeWidth={2}
                dot={false}
                connectNulls
                activeDot={{ r: 4, fill: XIRR_COLOR, strokeWidth: 0 }}
                animationDuration={850}
                animationBegin={180}
                animationEasing="ease-out"
              />
            )}

            {hasCagr && visibleCagr && (
              <Line
                type="monotone"
                dataKey="cagr"
                name="CAGR"
                stroke={CAGR_COLOR}
                strokeWidth={2}
                dot={false}
                connectNulls
                activeDot={{ r: 4, fill: CAGR_COLOR, strokeWidth: 0 }}
                animationDuration={850}
                animationBegin={180}
                animationEasing="ease-out"
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
        )}
      </div>

      {/* Custom Legend at Bottom (matching Equity Curve style) */}
      <div className="chart-legend">
        {[
          { key: 'xirr', label: 'XIRR', color: XIRR_COLOR, visible: visibleXirr, setVisible: setVisibleXirr },
          ...(hasCagr ? [{ key: 'cagr', label: 'CAGR', color: CAGR_COLOR, visible: visibleCagr, setVisible: setVisibleCagr }] : [])
        ].map((item) => {
          const isHidden = !item.visible;

          return (
            <button 
              key={item.key}
              onClick={() => item.setVisible(v => !v)}
              className={`
                flex items-center gap-2 py-1 transition-[opacity,filter] duration-200 cursor-pointer
                ${isHidden ? 'opacity-40 grayscale' : 'opacity-70 hover:opacity-100'}
              `}
            >
              <span 
                className="w-6 h-1.5 rounded-full shadow-sm" 
                style={{ backgroundColor: item.color }} 
              />
              <span className={`text-[11px] font-medium tracking-wide ${isHidden ? 'text-dim line-through' : 'text-subtle'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
