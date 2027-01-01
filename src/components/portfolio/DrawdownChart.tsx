'use client';

import { ChartArea } from 'lucide-react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  AreaChart,
  Area,
  ResponsiveContainer
} from 'recharts';
import { format, subMonths, subYears, startOfYear, parseISO } from 'date-fns';
import { getEvenMonthTicks, toYmdFast } from '@/lib/chart-ticks';
import { memo, useState, useMemo } from 'react';

type DataPoint = {
  date: Date | string;
  drawdown: number | null;
};

type DateRange = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL';

export default memo(function DrawdownChart({ data }: { data: DataPoint[] }) {
  const [dateRange, setDateRange] = useState<DateRange>('ALL');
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

  // Convert dates to formatted strings and drawdown to percentage
  const chartData = useMemo(
    () =>
      filteredData.map(d => ({
        ...d,
        dateStr: toYmdFast(d.date),
        drawdownPercent: d.drawdown !== null ? d.drawdown * 100 : 0,
      })),
    [filteredData]
  );

  // Evenly spaced month ticks
  const monthTicks = useMemo(() => getEvenMonthTicks(chartData), [chartData]);

  // Calculate min drawdown for Y-axis domain
  const yDomainMin = useMemo(() => {
    if (chartData.length === 0) return -1;
    let rawMin = Infinity;
    for (const d of chartData) {
      if (d.drawdownPercent < rawMin) rawMin = d.drawdownPercent;
    }
    const minDrawdown = isFinite(rawMin) ? rawMin : 0;
    return Math.min(-1, Math.floor(minDrawdown - 2));
  }, [chartData]);

  if (!data || data.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-dim">
        No data to display
      </div>
    );
  }

  const handleDateRangeChange = (_event: React.MouseEvent<HTMLElement>, newRange: DateRange | null) => {
    if (newRange !== null) {
      setDateRange(newRange);
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header with Title and Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-destructive/20 to-destructive/5 flex items-center justify-center">
                <ChartArea className="size-[18px] text-loss" />
            </div>
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Drawdown</span>
          </div>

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

      <div className="h-[320px] md:h-[400px] w-full mt-4">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-dim">
            No drawdown data recorded for the selected period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="drawdownGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--destructive)" stopOpacity={0.4}/>
                <stop offset="95%" stopColor="var(--destructive)" stopOpacity={0.05}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
            <XAxis 
              dataKey="dateStr" 
              stroke="var(--dim)"
              tickFormatter={(value) => {
                if (!value) return '';
                try {
                  return format(parseISO(String(value)), "MMM ''yy");
                } catch {
                  return String(value);
                }
              }}
              ticks={monthTicks}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              tickMargin={6}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
              interval="preserveStartEnd"
              minTickGap={36}
            />
            <YAxis width="auto"
              stroke="var(--dim)"
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              tickMargin={8}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value) => {
                if (value === undefined || value === null || isNaN(Number(value))) return '0%';
                return `${Number(value).toFixed(0)}%`;
              }}
              domain={[yDomainMin, 0]}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="drawdownPercent"
              name="Drawdown"
              stroke="var(--destructive)"
              strokeWidth={2}
              fill="url(#drawdownGradient)"
              dot={false}
              activeDot={{ r: 5, fill: 'var(--destructive)', strokeWidth: 2, stroke: 'var(--highlight)' }}
              animationDuration={850}
              animationBegin={180}
              animationEasing="ease-out"
            />
          </AreaChart>
        </ResponsiveContainer>
        )}
      </div>
    </div>
  );
});

 
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const drawdown = payload[0]?.value;
    let formattedDate = String(label || '');
    try {
      if (label) {
        formattedDate = format(parseISO(String(label)), 'MMM dd, yyyy');
      }
    } catch {
      formattedDate = String(label || '');
    }
    
    return (
      <div className="glass-card p-2 border border-border shadow-xl bg-overlay/80 backdrop-blur-md">
        <p className="text-[10px] text-muted-foreground mb-1">{formattedDate}</p>
        <div className="flex justify-between items-center gap-4 text-xs">
          <span className="font-medium text-loss">Drawdown</span>
          <span className="font-mono text-destructive-light">{typeof drawdown === 'number' ? drawdown.toFixed(2) : '0.00'}%</span>
        </div>
      </div>
    );
  }
  return null;
};
