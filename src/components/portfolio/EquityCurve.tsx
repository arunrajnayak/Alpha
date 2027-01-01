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
  Area,
  ComposedChart
} from 'recharts';
import { format, subMonths, subYears, startOfYear, parseISO, startOfDay, endOfDay } from 'date-fns';
import { getEvenMonthTicks, toYmdFast } from '@/lib/chart-ticks';
import { memo, useState, useMemo } from 'react';
import { MarketDatePicker } from '@/components/ui/MarketDatePicker';
import { sampleExtrema } from '@/lib/sample-extrema';
import { todayISTYmd } from '@/lib/tz';

type DataPoint = {
  date: Date | string;
  portfolioNAV: number;
  niftyNAV: number | null;
  nifty500Momentum50NAV: number | null;
  niftyMidcap100NAV: number | null;
  niftySmallcap250NAV: number | null;
  niftyMicrocap250NAV: number | null;
  investedCapital: number;
  totalEquity: number;
};

const series = ['portfolioNAV', 'niftyNAV', 'nifty500Momentum50NAV', 'niftyMidcap100NAV',
  'niftySmallcap250NAV', 'niftyMicrocap250NAV'] as const;

type DateRange = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL' | 'CUSTOM';

export default memo(function EquityCurve({ data }: { data: DataPoint[] }) {
  const [visible, setVisible] = useState<{ [key: string]: boolean }>({
    portfolioNAV: true,
    niftyNAV: true,
    nifty500Momentum50NAV: true,
    niftyMidcap100NAV: true,
    niftySmallcap250NAV: true,
    niftyMicrocap250NAV: true,
  });
  const [dateRange, setDateRange] = useState<DateRange>('ALL');
  const [customStart, setCustomStart] = useState<Date | null>(subYears(parseISO(todayISTYmd()), 1));
  const [customEnd, setCustomEnd] = useState<Date | null>(parseISO(todayISTYmd()));
  const [hoveredSeries, setHoveredSeries] = useState<string | null>(null);

  // Filter data based on selected date range
  const filteredData = useMemo(() => {
    if (!data || data.length === 0) return [];
    
    const now = parseISO(todayISTYmd());
    let startDate: Date;
    let endDate: Date = now;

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
      case 'CUSTOM':
        if (customStart && customEnd) {
          const s = startOfDay(customStart);
          const e = endOfDay(customEnd);
          if (s <= e) {
            startDate = s;
            endDate = e;
          } else {
            startDate = startOfDay(customEnd);
            endDate = endOfDay(customStart);
          }
        } else if (customStart) {
          startDate = startOfDay(customStart);
        } else if (customEnd) {
          endDate = endOfDay(customEnd);
          startDate = subYears(endDate, 1);
        } else {
          return data; // Fallback to all data if custom start undefined
        }
        break;
      case 'ALL':
      default:
        return data;
    }

    const startYmd = format(startDate, 'yyyy-MM-dd');
    const endYmd = format(endDate, 'yyyy-MM-dd');

    // Find the last snapshot strictly before startYmd so the first day in range
    // (e.g. Jan 1 for YTD) is measured against the prior period close (e.g. Dec 31).
    let anchor: DataPoint | undefined;
    const inRange: DataPoint[] = [];
    for (const d of data) {
      const ymd = toYmdFast(d.date);
      if (ymd < startYmd) {
        anchor = d;
      } else if (ymd <= endYmd) {
        inRange.push(d);
      }
    }

    const rawFiltered = anchor ? [anchor, ...inRange] : inRange;

    if (rawFiltered.length === 0) return [];

    // Rebase to 100 at start
    const basePortfolio = rawFiltered[0]?.portfolioNAV;
    
    // Better strategy for indices: Find the first non-null value in the filtered set used as base.
    const firstNifty = rawFiltered.find(d => d.niftyNAV !== null)?.niftyNAV;
    const firstMomentum = rawFiltered.find(d => d.nifty500Momentum50NAV !== null)?.nifty500Momentum50NAV;
    const firstMidcap = rawFiltered.find(d => d.niftyMidcap100NAV !== null)?.niftyMidcap100NAV;
    const firstSmallcap = rawFiltered.find(d => d.niftySmallcap250NAV !== null)?.niftySmallcap250NAV;
    const firstMicrocap = rawFiltered.find(d => d.niftyMicrocap250NAV !== null)?.niftyMicrocap250NAV;

    return rawFiltered.map(d => ({
        ...d,
        portfolioNAV: (basePortfolio && basePortfolio > 0) ? (d.portfolioNAV / basePortfolio) * 100 : 100,
        niftyNAV: d.niftyNAV && firstNifty ? (d.niftyNAV / firstNifty) * 100 : (d.niftyNAV === null ? null : 100),
        nifty500Momentum50NAV: d.nifty500Momentum50NAV && firstMomentum ? (d.nifty500Momentum50NAV / firstMomentum) * 100 : (d.nifty500Momentum50NAV === null ? null : 100),
        niftyMidcap100NAV: d.niftyMidcap100NAV && firstMidcap ? (d.niftyMidcap100NAV / firstMidcap) * 100 : (d.niftyMidcap100NAV === null ? null : 100),
        niftySmallcap250NAV: d.niftySmallcap250NAV && firstSmallcap ? (d.niftySmallcap250NAV / firstSmallcap) * 100 : (d.niftySmallcap250NAV === null ? null : 100),
        niftyMicrocap250NAV: d.niftyMicrocap250NAV && firstMicrocap ? (d.niftyMicrocap250NAV / firstMicrocap) * 100 : (d.niftyMicrocap250NAV === null ? null : 100),
    }));
  }, [data, dateRange, customStart, customEnd]);

  // Convert dates to formatted strings for chart (memoized to avoid re-running on legend hover)
  const chartData = useMemo(
    () =>
      filteredData.map(d => ({
        ...d,
        dateStr: toYmdFast(d.date),
      })),
    [filteredData]
  );

  const [width, setWidth] = useState(800);
  const plotted = useMemo(() => sampleExtrema(chartData, series, width), [chartData, width]);
  const animate = chartData.length <= 250 ? 'auto' : false;

  // Evenly spaced month ticks (avoid uneven Recharts auto-hiding)
  const xTicks = useMemo(() => getEvenMonthTicks(plotted), [plotted]);

  // Calculate global minimum for Y-axis domain based on visible series
  const yDomainMin = useMemo(() => {
    let globalMin = Infinity;
    for (const d of chartData) {
      if (visible.portfolioNAV && d.portfolioNAV !== null) globalMin = Math.min(globalMin, d.portfolioNAV);
      if (visible.niftyNAV && d.niftyNAV !== null) globalMin = Math.min(globalMin, d.niftyNAV);
      if (visible.nifty500Momentum50NAV && d.nifty500Momentum50NAV !== null) globalMin = Math.min(globalMin, d.nifty500Momentum50NAV);
      if (visible.niftyMidcap100NAV && d.niftyMidcap100NAV !== null) globalMin = Math.min(globalMin, d.niftyMidcap100NAV);
      if (visible.niftySmallcap250NAV && d.niftySmallcap250NAV !== null) globalMin = Math.min(globalMin, d.niftySmallcap250NAV);
      if (visible.niftyMicrocap250NAV && d.niftyMicrocap250NAV !== null) globalMin = Math.min(globalMin, d.niftyMicrocap250NAV);
    }
    if (globalMin === Infinity) globalMin = 0;
    return Math.floor(globalMin - 10);
  }, [chartData, visible]);

  if (!data || data.length === 0) {
    return (
      <div className="glass-card p-8 text-center">
        <ChartLine className="size-4 text-4xl text-disabled mb-4 block" />
        <p className="text-muted-foreground">No data to display</p>
      </div>
    );
  }

  const handleDateRangeChange = (_event: React.MouseEvent<HTMLElement>, newRange: DateRange | null) => {
    if (newRange !== null) {
      setDateRange(newRange);
    }
  };

  return (
    <div className="w-full h-full flex flex-col">
      <div className="page-toolbar mb-2">
        <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center">
                <ChartLine className="size-[18px] text-primary-text" />
            </div>
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Equity Curve</span>
        </div>
      
        <div className="flex flex-col sm:flex-row gap-4 items-center w-full md:w-auto justify-end">
        {dateRange === 'CUSTOM' && (
            <div className="grid grid-cols-2 gap-2 w-full max-w-[21rem] alpha-enter">
                <MarketDatePicker label="Start Date" value={customStart && format(customStart, 'yyyy-MM-dd')}
                    onChange={value => setCustomStart(value ? parseISO(value) : null)} />
                <MarketDatePicker label="End Date" value={customEnd && format(customEnd, 'yyyy-MM-dd')}
                    onChange={value => setCustomEnd(value ? parseISO(value) : null)} />
            </div>
        )}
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
          <SegmentedOption value="CUSTOM">CUSTOM</SegmentedOption>
        </SegmentedControl>
      </div>
    </div>
      <div className="h-[280px] md:h-[380px] w-full mt-2">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-dim">
            No portfolio performance data recorded for the selected period
          </div>
        ) : (
          <ResponsiveContainer onResize={w => setWidth(Math.round(w))} width="100%" height="100%" minWidth={0}>
          <ComposedChart data={plotted} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="portfolioGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.18}/>
              <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="niftyGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--accent-violet)" stopOpacity={0.2}/>
              <stop offset="95%" stopColor="var(--accent-violet)" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="momentumGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--success)" stopOpacity={0.2}/>
              <stop offset="95%" stopColor="var(--success)" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="midcapGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--caution)" stopOpacity={0.2}/>
              <stop offset="95%" stopColor="var(--caution)" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="smallcapGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#ec4899" stopOpacity={0.2}/>
              <stop offset="95%" stopColor="#ec4899" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="microcapGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--notice-text)" stopOpacity={0.2}/>
              <stop offset="95%" stopColor="var(--notice-text)" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis
            dataKey="dateStr"
            height={24}
            tickMargin={6}
            minTickGap={28}
            interval="preserveStartEnd"
            stroke="var(--dim)"
            tickFormatter={(value) => format(parseISO(value), "MMM ''yy")}
            ticks={xTicks}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: 'var(--line)' }}
          />
          <YAxis
            width="auto"
            tickMargin={8}
            stroke="var(--dim)"
            tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value) => value.toFixed(0)}
            domain={[yDomainMin, 'auto']}
            allowDataOverflow={true}
          />
          <Tooltip content={<CustomTooltip />} />
          <Area
            isAnimationActive={animate}
            type="monotone"
            dataKey="portfolioNAV"
            stroke="transparent"
            fill="url(#portfolioGradient)"
            legendType="none"
            tooltipType="none"
            hide={!visible.portfolioNAV}
            fillOpacity={hoveredSeries && hoveredSeries !== 'portfolioNAV' ? 0.05 : 1}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Line
            isAnimationActive={animate}
            type="monotone"
            dataKey="portfolioNAV"
            name="My NAV"
            stroke="var(--primary)"
            strokeWidth={hoveredSeries === 'portfolioNAV' ? 4 : 3}
            strokeOpacity={hoveredSeries && hoveredSeries !== 'portfolioNAV' ? 0.1 : 1}
            dot={false}
            activeDot={{ r: 6, fill: 'var(--primary)', strokeWidth: 2, stroke: 'var(--highlight)' }}
            hide={!visible.portfolioNAV}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Area
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftyNAV"
            stroke="transparent"
            fill="url(#niftyGradient)"
            legendType="none"
            tooltipType="none"
            hide={!visible.niftyNAV}
            fillOpacity={hoveredSeries && hoveredSeries !== 'niftyNAV' ? 0.05 : 1}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Line
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftyNAV"
            name="Nifty"
            stroke="var(--accent-violet)"
            strokeWidth={hoveredSeries === 'niftyNAV' ? 3.5 : 2.5}
            strokeOpacity={hoveredSeries && hoveredSeries !== 'niftyNAV' ? 0.1 : 1}
            dot={false}
            activeDot={{ r: 5, fill: 'var(--accent-violet)', strokeWidth: 2, stroke: 'var(--highlight)' }}
            hide={!visible.niftyNAV}
            connectNulls={true}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />

          <Area
            isAnimationActive={animate}
            type="monotone"
            dataKey="nifty500Momentum50NAV"
            stroke="transparent"
            fill="url(#momentumGradient)"
            legendType="none"
            tooltipType="none"
            hide={!visible.nifty500Momentum50NAV}
            fillOpacity={hoveredSeries && hoveredSeries !== 'nifty500Momentum50NAV' ? 0.05 : 1}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Line
            isAnimationActive={animate}
            type="monotone"
            dataKey="nifty500Momentum50NAV"
            name="N500M50"
            stroke="var(--success)"
            strokeWidth={hoveredSeries === 'nifty500Momentum50NAV' ? 3 : 2}
            strokeOpacity={hoveredSeries && hoveredSeries !== 'nifty500Momentum50NAV' ? 0.1 : 1}
            dot={false}
            activeDot={{ r: 5, fill: 'var(--success)', strokeWidth: 2, stroke: 'var(--highlight)' }}
            hide={!visible.nifty500Momentum50NAV}
            connectNulls={true}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Area
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftyMidcap100NAV"
            stroke="transparent"
            fill="url(#midcapGradient)"
            legendType="none"
            tooltipType="none"
            hide={!visible.niftyMidcap100NAV}
            fillOpacity={hoveredSeries && hoveredSeries !== 'niftyMidcap100NAV' ? 0.05 : 1}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Line
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftyMidcap100NAV"
            name="Midcap 100"
            stroke="var(--caution)"
            strokeWidth={hoveredSeries === 'niftyMidcap100NAV' ? 3 : 2}
            strokeOpacity={hoveredSeries && hoveredSeries !== 'niftyMidcap100NAV' ? 0.1 : 1}
            dot={false}
            activeDot={{ r: 5, fill: 'var(--caution)', strokeWidth: 2, stroke: 'var(--highlight)' }}
            hide={!visible.niftyMidcap100NAV}
            connectNulls={true}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />

          <Area
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftySmallcap250NAV"
            stroke="transparent"
            fill="url(#smallcapGradient)"
            legendType="none"
            tooltipType="none"
            hide={!visible.niftySmallcap250NAV}
            fillOpacity={hoveredSeries && hoveredSeries !== 'niftySmallcap250NAV' ? 0.05 : 1}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Line
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftySmallcap250NAV"
            name="Smallcap 250"
            stroke="#ec4899"
            strokeWidth={hoveredSeries === 'niftySmallcap250NAV' ? 3 : 2}
            strokeOpacity={hoveredSeries && hoveredSeries !== 'niftySmallcap250NAV' ? 0.1 : 1}
            dot={false}
            activeDot={{ r: 5, fill: '#ec4899', strokeWidth: 2, stroke: 'var(--highlight)' }}
            hide={!visible.niftySmallcap250NAV}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />

          <Area
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftyMicrocap250NAV"
            stroke="transparent"
            fill="url(#microcapGradient)"
            legendType="none"
            tooltipType="none"
            hide={!visible.niftyMicrocap250NAV}
            fillOpacity={hoveredSeries && hoveredSeries !== 'niftyMicrocap250NAV' ? 0.05 : 1}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
          <Line
            isAnimationActive={animate}
            type="monotone"
            dataKey="niftyMicrocap250NAV"
            name="Microcap 250"
            stroke="var(--notice-text)"
            strokeWidth={hoveredSeries === 'niftyMicrocap250NAV' ? 3 : 2}
            strokeOpacity={hoveredSeries && hoveredSeries !== 'niftyMicrocap250NAV' ? 0.1 : 1}
            dot={false}
            activeDot={{ r: 5, fill: 'var(--notice-text)', strokeWidth: 2, stroke: 'var(--highlight)' }}
            hide={!visible.niftyMicrocap250NAV}
            animationDuration={850}
            animationBegin={180}
            animationEasing="ease-out"
          />
        </ComposedChart>
      </ResponsiveContainer>
      )}
      </div>
      
      {/* Custom Legend */}
      <div className="chart-legend">
        {[
          { key: 'portfolioNAV', label: 'My NAV', color: 'var(--primary)' },
          { key: 'niftyNAV', label: 'Nifty', color: 'var(--accent-violet)' },
          { key: 'nifty500Momentum50NAV', label: 'N500M50', color: 'var(--success)' },
          { key: 'niftyMidcap100NAV', label: 'Midcap 100', color: 'var(--caution)' },
          { key: 'niftySmallcap250NAV', label: 'Smallcap 250', color: '#ec4899' },
          { key: 'niftyMicrocap250NAV', label: 'Microcap 250', color: 'var(--notice-text)' },
        ].map((item) => {
          const isHidden = !visible[item.key];
          const isHovered = hoveredSeries === item.key;
          const isDimmed = hoveredSeries && !isHovered;

          return (
            <button 
              key={item.key}
              onClick={() => setVisible(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
              onMouseEnter={() => setHoveredSeries(item.key)}
              onMouseLeave={() => setHoveredSeries(null)}
              className={`
                flex items-center gap-2 py-1 transition-[opacity,transform,filter] duration-200 cursor-pointer
                ${isHidden ? 'opacity-40 grayscale' : ''}
                ${isHovered 
                    ? 'scale-105 opacity-100' 
                    : isDimmed 
                        ? 'opacity-30 blur-[0.5px]' 
                        : 'opacity-70 hover:opacity-100'}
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
});

 
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const validNames = ['My NAV', 'Nifty', 'N500M50', 'Midcap 100', 'Smallcap 250', 'Microcap 250'];
    const filteredPayload = payload
       
      .filter((entry: any) => validNames.includes(entry.name))
       
      .sort((a: any, b: any) => validNames.indexOf(a.name) - validNames.indexOf(b.name));
    
    if (filteredPayload.length === 0) return null;

    return (
      <div className="glass-card p-2 border border-border shadow-xl bg-overlay/80 backdrop-blur-md">
        <p className="text-[10px] text-muted-foreground mb-1">{format(parseISO(label), 'MMM dd, yyyy')}</p>
        { }
        {filteredPayload.map((entry: any, index: number) => (
          <div key={index} className="flex justify-between items-center gap-4 text-xs">
            <span className="font-medium" style={{ color: entry.color }}>{entry.name}</span>
            <span className="font-mono text-foreground">{entry.value?.toFixed(2)}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};
