'use client';

import { ChartBar } from 'lucide-react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import { 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  ComposedChart,
  Cell,
  ReferenceLine
} from 'recharts';
import { format, subMonths, subYears, startOfYear, parseISO } from 'date-fns';
import { getEvenMonthTicks, toYmdFast } from '@/lib/chart-ticks';
import { memo, useState, useMemo } from 'react';

type DataPoint = {
  date: Date | string;
  dailyPnL: number | null;
  dailyReturn?: number | null;
};

type DateRange = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL';
type DisplayMode = 'absolute' | 'percentage';

export default memo(function DailyPnLChart({ data, privacyMode = false }: { data: DataPoint[]; privacyMode?: boolean }) {
  const [dateRange, setDateRange] = useState<DateRange>('ALL');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('absolute');
  const activeDisplayMode: DisplayMode = privacyMode ? 'percentage' : displayMode;
  const [now] = useState(() => new Date());

  // Filter data based on selected date range
  const filteredData = useMemo(() => {
    if (!data || data.length === 0) return [];
    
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

    return data.filter(d => {
      const date = typeof d.date === 'string' ? parseISO(d.date) : new Date(d.date);
      return date >= startDate && date <= endDate;
    });
  }, [data, dateRange, now]);

  // Convert dates to formatted strings for chart and filter out null dailyPnL
  const chartData = useMemo(
    () =>
      filteredData
        .filter(d => d.dailyPnL !== null && d.dailyPnL !== 0)
        .map(d => ({
          ...d,
          dateStr: toYmdFast(d.date),
          dailyPnL: d.dailyPnL ?? 0,
          dailyReturnPct: (d.dailyReturn ?? 0) * 100
        })),
    [filteredData]
  );

  // Evenly spaced month ticks
  const monthTicks = useMemo(() => getEvenMonthTicks(chartData), [chartData]);

  if (!data || data.length === 0) {
    return (
      <div className="glass-card p-8 text-center">
        <ChartBar className="size-4 text-4xl text-disabled mb-4 block" />
        <p className="text-muted-foreground">No data to display</p>
      </div>
    );
  }

  const handleDateRangeChange = (_event: React.MouseEvent<HTMLElement>, newRange: DateRange | null) => {
    if (newRange !== null) {
      setDateRange(newRange);
    }
  };

  const handleDisplayModeChange = (_event: React.MouseEvent<HTMLElement>, newMode: DisplayMode | null) => {
    if (newMode !== null) {
      setDisplayMode(newMode);
    }
  };

  // Format number in Indian style (lakhs/crores)
  const formatIndianNumber = (value: number) => {
    const absValue = Math.abs(value);
    if (absValue >= 10000000) {
      return `${(value / 10000000).toFixed(2)}Cr`;
    } else if (absValue >= 100000) {
      return `${(value / 100000).toFixed(2)}L`;
    } else if (absValue >= 1000) {
      return `${(value / 1000).toFixed(1)}K`;
    }
    return value.toFixed(0);
  };

  return (
    <div className="w-full h-full flex flex-col">
      <div className="page-toolbar mb-4">
        <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-warning/20 to-warning/5 flex items-center justify-center">
                <ChartBar className="size-[18px] text-warning-text" />
            </div>
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Daily Gain/Loss</span>
        </div>
      
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:justify-end">
          {/* Display Mode Toggle */}
          {!privacyMode && (
            <SegmentedControl
              value={displayMode}
              exclusive
              onChange={handleDisplayModeChange}
              size="small"
              aria-label="Display units"
            >
              <SegmentedOption value="absolute">₹ Absolute</SegmentedOption>
              <SegmentedOption value="percentage">% Percentage</SegmentedOption>
            </SegmentedControl>
          )}

          {/* Date Range Toggle */}
          <SegmentedControl
            value={dateRange}
            exclusive
            onChange={handleDateRangeChange}
            size="small"
            aria-label="Date range"
          >
            <SegmentedOption value="1M">1M</SegmentedOption>
            <SegmentedOption value="3M">3M</SegmentedOption>
            <SegmentedOption value="6M">6M</SegmentedOption>
            <SegmentedOption value="YTD">YTD</SegmentedOption>
            <SegmentedOption value="1Y">1Y</SegmentedOption>
            <SegmentedOption value="ALL">ALL</SegmentedOption>
          </SegmentedControl>
        </div>
    </div>
      <div className="h-[300px] md:h-[400px] w-full mt-4">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-dim">
            No trading gains or losses recorded in the selected period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={chartData} margin={{ top: 10, right: 5, left: 0, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis
            dataKey="dateStr"
            stroke="var(--dim)"
            tickFormatter={(value) => format(parseISO(value), "MMM ''yy")}
            ticks={monthTicks}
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
            tickFormatter={(value) => 
              activeDisplayMode === 'absolute' 
                ? formatIndianNumber(value) 
                : `${value.toFixed(2)}%`
            }
          />
          <Tooltip content={<CustomTooltip displayMode={activeDisplayMode} />} />
          <ReferenceLine y={0} stroke="color-mix(in srgb, var(--highlight) 20%, transparent)" strokeWidth={1} />
          <Bar
            dataKey={activeDisplayMode === 'absolute' ? 'dailyPnL' : 'dailyReturnPct'}
            name={activeDisplayMode === 'absolute' ? 'Daily P/L' : 'Daily Return'}
            radius={[2, 2, 0, 0]}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          >
            {chartData.map((entry, index) => {
              const val = activeDisplayMode === 'absolute' ? entry.dailyPnL : entry.dailyReturnPct;
              return (
                <Cell 
                  key={`cell-${index}`} 
                  fill={val >= 0 ? 'var(--success)' : 'var(--destructive)'}
                  fillOpacity={0.8}
                />
              );
            })}
          </Bar>
        </ComposedChart>
      </ResponsiveContainer>
      )}
      </div>
    </div>
  );
});

 
const CustomTooltip = ({ active, payload, label, displayMode }: any) => {
  if (active && payload && payload.length) {
    const value = payload[0]?.value ?? 0;
    const isPositive = value >= 0;
    
    // Format number with Indian locale
    const formatCurrency = (num: number) => {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0
      }).format(num);
    };

    const formatPercent = (num: number) => {
      return `${num >= 0 ? '+' : ''}${num.toFixed(2)}%`;
    };

    return (
      <div className="glass-card p-2 border border-border shadow-xl bg-overlay/80 backdrop-blur-md">
        <p className="text-[10px] text-muted-foreground mb-1">{format(parseISO(label), 'MMM dd, yyyy')}</p>
        <div className="flex justify-between items-center gap-4 text-xs">
          <span className="font-medium text-subtle">
            {displayMode === 'absolute' ? 'Daily P/L' : 'Daily Return'}
          </span>
          <span className={`font-mono font-semibold ${isPositive ? 'text-gain' : 'text-loss'}`}>
            {displayMode === 'absolute' ? formatCurrency(value) : formatPercent(value)}
          </span>
        </div>
      </div>
    );
  }
  return null;
};
