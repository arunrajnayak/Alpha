'use client';

import { memo, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';
import { revealViewport } from '@/lib/ui-motion';
import { istTimeParts } from '@/lib/tz';
import type { PnLHistoryPoint } from '@/context/LiveDataContext';

import type { Variants } from 'motion/react';

interface IntradayPnLChartProps {
  data: PnLHistoryPoint[];
  itemVariants: Variants;
  downloading?: boolean;
}

// Benchmark series config — mirrors EquityCurve legend pattern
const BENCHMARKS = [
  { key: 'portfolio', dataKey: 'percent',       label: 'Portfolio',  color: 'var(--success)' },
  { key: 'nifty50',  dataKey: 'nifty50Percent', label: 'Nifty 50',   color: 'var(--accent-violet)' },
  { key: 'n500m50',  dataKey: 'n500m50Percent', label: 'N500M50',    color: 'var(--info)' },
] as const;

type SeriesKey = (typeof BENCHMARKS)[number]['key'];

function CustomTooltip({ active, payload, label, seriesVisible, isPositive }: any) {
  if (!active || !payload || !payload.length) return null;

  const payloadMap = new Map();
  for (const entry of payload) {
    payloadMap.set(entry.dataKey, entry);
  }

  return (
    <div className="bg-card-alt/95 backdrop-blur-sm border border-border rounded-xl px-3.5 py-2.5 shadow-2xl min-w-[150px]">
      <p className="text-[13px] font-medium text-muted-foreground mb-2 pb-1.5 border-b border-highlight/8">{label}</p>
      <div className="flex flex-col gap-1.5">
        {BENCHMARKS.map(item => {
          if (seriesVisible && !seriesVisible[item.key]) return null;
          const entry = payloadMap.get(item.dataKey);
          const value = entry?.value ?? null;
          let formatted;
          if (value == null) {
            formatted = '—';
          } else {
            const sign = value >= 0 ? '+' : '';
            formatted = `${sign}${value.toFixed(2)}%`;
          }

          let itemColor: string = item.color;
          if (item.key === 'portfolio') {
            const isValPositive = value != null ? value >= 0 : isPositive;
            itemColor = isValPositive ? 'var(--success)' : 'var(--destructive)';
          }

          return (
            <div key={item.key} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: itemColor }} />
                <span className="text-[13px] text-muted-foreground">{item.label}</span>
              </div>
              <span
                className="text-sm font-bold tabular-nums"
                style={{ color: value == null ? 'var(--dim)' : itemColor }}
              >
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}



interface XTickProps {
  x?: number | string;
  y?: number | string;
  index?: number;
  visibleTicksCount?: number;
  payload?: { value?: string };
}

function renderXTick({ x = 0, y = 0, payload, index, visibleTicksCount }: XTickProps) {
  const isFirst = index === 0;
  const isLast = visibleTicksCount !== undefined && index === visibleTicksCount - 1;
  const textAnchor = isFirst ? 'start' : isLast ? 'end' : 'middle';
  return (
    <text
      x={x}
      y={y}
      dy={2}
      dominantBaseline="hanging"
      fill="var(--axis)"
      fontSize={12}
      textAnchor={textAnchor}
    >
      {payload?.value}
    </text>
  );
}

const IntradayPnLChart = memo(function IntradayPnLChart({
  data,
  itemVariants,
  downloading,
}: IntradayPnLChartProps) {
  // Toggle pills state — all on by default
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({
    portfolio: true,
    nifty50: true,
    n500m50: true,
  });
  const [hoveredSeries, setHoveredSeries] = useState<SeriesKey | null>(null);

  const toggleSeries = (key: SeriesKey) =>
    setVisible(prev => ({ ...prev, [key]: !prev[key] }));

  // Format data for chart — dedup by minute (keep last point per minute)
  const chartData = useMemo(() => {
    const uniquePoints = new Map<string, PnLHistoryPoint>();
    data.forEach(point => {
      const { hour, minute: minutes } = istTimeParts(point.time);
      const minute = [hour, minutes].map(n => String(n).padStart(2, '0')).join(':');
      uniquePoints.set(minute, point);
    });

    return Array.from(uniquePoints, ([timeShort, point]) => ({
      timeShort,
      pnl: point.pnl,
      percent: point.percent,
      nifty50Percent: point.nifty50Percent ?? null,
      n500m50Percent: point.n500m50Percent ?? null,
    }));
  }, [data]);

  // Determine overall direction (use last data point)
  const isPositive = chartData.length > 0 ? chartData[chartData.length - 1].percent >= 0 : true;

  // Y-axis domain + gradient offsets
  const { minPercent, maxPercent, offsetFill, offsetStroke } = useMemo(() => {
    if (chartData.length === 0) {
      return { minPercent: -1, maxPercent: 1, offsetFill: 0.5, offsetStroke: 0.5 };
    }

    // Collect all visible series values for a unified Y domain
    const allValues: number[] = [];
    chartData.forEach(d => {
      allValues.push(d.percent);
      if (d.nifty50Percent != null) allValues.push(d.nifty50Percent);
      if (d.n500m50Percent != null) allValues.push(d.n500m50Percent);
    });

    const percs = chartData.map(d => d.percent);
    const dataMin = Math.min(...percs);
    const dataMax = Math.max(...percs);
    const domainMin = Math.min(Math.min(...allValues), 0);
    const domainMax = Math.max(Math.max(...allValues), 0);

    const range = Math.abs(domainMax - domainMin);
    const MIN_PAD_PCT = 0.02;
    const padding = Math.max(range * 0.1, MIN_PAD_PCT);

    const finalMin = domainMin - padding;
    const finalMax = domainMax + padding;

    // Gradient offsets relative to portfolio series range only
    const strokeRange = dataMax - dataMin;
    const strokeOffset = strokeRange > 0 ? (dataMax - 0) / strokeRange : (dataMax >= 0 ? 1 : 0);

    const fillTop = dataMax;
    const fillBottom = finalMin;
    const fillRange = fillTop - fillBottom;
    const fillOffset = fillRange > 0 ? (fillTop - 0) / fillRange : (fillTop >= 0 ? 1 : 0);

    return {
      minPercent: finalMin,
      maxPercent: finalMax,
      offsetStroke: Math.max(0, Math.min(1, strokeOffset)),
      offsetFill: Math.max(0, Math.min(1, fillOffset)),
    };
  }, [chartData]);

  // Don't render if insufficient data
  if (chartData.length < 2) return null;

  const lastIndex = chartData.length - 1;
  const intervals = Math.min(6, lastIndex);
  const timeTicks = Array.from({ length: intervals + 1 }, (_, i) =>
    chartData[Math.round(i * lastIndex / intervals)].timeShort
  );

  return (
    <motion.div
      variants={itemVariants}
      initial="hidden"
      whileInView="visible"
      viewport={revealViewport}
      animate={downloading ? "visible" : undefined}
      data-motion-section
      className={`flex min-h-[var(--slot-height)] flex-col relative overflow-hidden rounded-2xl border shadow-xl bg-gradient-to-br from-card-alt via-muted/50 to-card-alt ${
        isPositive ? 'border-success/20' : 'border-destructive/20'
      }`}
    >
      <div className="flex flex-1 flex-col px-3 sm:px-5 pt-3 pb-2">
        {/* Header */}
        <div className="mb-2 ml-1.5 sm:-ml-0.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h3 className="live-section-title">Intraday P/L</h3>
          <div className="compact-controls flex items-center justify-start flex-wrap gap-x-2 gap-y-1 sm:gap-x-4">
            {BENCHMARKS.map(item => {
              const isHidden = !visible[item.key];
              const isHovered = hoveredSeries === item.key;
              const isDimmed = hoveredSeries !== null && !isHovered;
              const itemColor = item.key === 'portfolio' ? (isPositive ? 'var(--success)' : 'var(--destructive)') : item.color;

              return (
                <button
                  key={item.key}
                  aria-pressed={!isHidden}
                  onClick={() => toggleSeries(item.key)}
                  onMouseEnter={() => setHoveredSeries(item.key)}
                  onMouseLeave={() => setHoveredSeries(null)}
                  className={`flex items-center gap-1.5 py-1 transition-all duration-200 cursor-pointer ${
                    isHidden ? 'opacity-40 grayscale' : ''
                  } ${
                    isHovered
                      ? 'scale-105 opacity-100'
                      : isDimmed
                      ? 'opacity-30 blur-[0.5px]'
                      : 'opacity-90 hover:opacity-100'
                  }`}
                >
                  <span
                    className="w-4 sm:w-5 h-1.5 rounded-full shadow-sm flex-shrink-0"
                    style={{ backgroundColor: itemColor }}
                  />
                  <span
                    className={`text-xs sm:text-[13px] font-medium tracking-wide ${
                      isHidden ? 'text-dim line-through' : 'text-subtle'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chart */}
        <div className="relative flex-1 min-h-48">
          <ResponsiveContainer width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
            <ComposedChart data={chartData} margin={{ top: 5, right: 4, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="splitColorGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--success)" stopOpacity={0.4} />
                  <stop offset={`${offsetFill * 100}%`} stopColor="var(--success)" stopOpacity={0.1} />
                  <stop offset={`${offsetFill * 100}%`} stopColor="var(--destructive)" stopOpacity={0.1} />
                  <stop offset="100%" stopColor="var(--destructive)" stopOpacity={0.4} />
                </linearGradient>
                <linearGradient id="splitColorStroke" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--success)" />
                  <stop offset={`${offsetStroke * 100}%`} stopColor="var(--success)" />
                  <stop offset={`${offsetStroke * 100}%`} stopColor="var(--destructive)" />
                  <stop offset="100%" stopColor="var(--destructive)" />
                </linearGradient>
              </defs>

              <XAxis
                dataKey="timeShort"
                height={26}
                tickMargin={6}
                tick={renderXTick}
                axisLine={{ stroke: 'var(--line)' }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={12}
                ticks={timeTicks}
              />
              <YAxis
                width="auto"
                domain={[minPercent, maxPercent]}
                tick={{ fill: 'var(--axis)', fontSize: 12 }}
                tickMargin={8}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value) => {
                  const normalized = Math.abs(value) < 0.05 ? 0 : value;
                  return `${normalized.toFixed(1)}%`;
                }}
              />
              <Tooltip
                content={(props) => <CustomTooltip {...props} seriesVisible={visible} isPositive={isPositive} />}
                cursor={{ stroke: 'var(--disabled)', strokeDasharray: '4 4' }}
              />
              <ReferenceLine y={0} stroke="var(--disabled)" strokeWidth={1} strokeDasharray="4 4" />

              {/* Portfolio area — split-color gradient */}
              <Area
                type="monotone"
                dataKey="percent"
                stroke="url(#splitColorStroke)"
                strokeWidth={hoveredSeries === 'portfolio' ? 4 : 3}
                fill="url(#splitColorGradient)"
                activeDot={{ r: 5, strokeWidth: 0, fill: 'var(--highlight)' }}
                baseValue={minPercent}
                hide={!visible.portfolio}
              />

              {/* Nifty 50 benchmark line */}
              <Line
                type="monotone"
                dataKey="nifty50Percent"
                stroke="var(--accent-violet)"
                strokeWidth={1.5}
                strokeDasharray="2 2"
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: 'var(--accent-violet)' }}
                connectNulls
                hide={!visible.nifty50}
              />

              {/* Nifty500 Momentum 50 benchmark line */}
              <Line
                type="monotone"
                dataKey="n500m50Percent"
                stroke="var(--info)"
                strokeWidth={1.5}
                strokeDasharray="2 2"
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: 'var(--info)' }}
                connectNulls
                hide={!visible.n500m50}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </motion.div>
  );
});

export default IntradayPnLChart;
