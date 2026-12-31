'use client';

import { TrendingUp } from 'lucide-react';
import { MarketChartFrame } from './MarketChartFrame';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { usePhoneLayout } from '@/hooks/usePhoneLayout';
import React, { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import type { IntradayBreadthPoint, NSEMarketBreadthData } from '@/app/actions/market-breadth';
import { istTimeParts, todayISTYmd } from '@/lib/tz';

interface IntradayMarketBreadthChartProps {
  points: IntradayBreadthPoint[];
  breadth?: NSEMarketBreadthData | null;
  date?: string;
  isToday?: boolean;
  isLive?: boolean;
  loading?: boolean;
}

interface BreadthChartPoint extends IntradayBreadthPoint {
  minuteOfDay: number;
}

interface TooltipPayloadItem {
  dataKey: string;
  name: string;
  value: number;
  color: string;
  payload: BreadthChartPoint;
}

const SESSION_OPEN_MIN = 9 * 60 + 15; // 09:15 IST
const SESSION_CLOSE_MIN = 15 * 60 + 30; // 15:30 IST

function toISTMinuteOfDay(point: IntradayBreadthPoint): number {
  const parsed = new Date(point.timestamp);
  if (!Number.isNaN(parsed.getTime())) {
    const { hour, minute, second } = istTimeParts(parsed);
    return hour * 60 + minute + second / 60;
  }
  const match = /^(\d{1,2}):(\d{2})/.exec(point.time);
  if (match) {
    return Number(match[1]) * 60 + Number(match[2]);
  }
  return SESSION_OPEN_MIN;
}

function formatMinuteOfDay(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60) % 24;
  const m = rounded % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computeTimeAxis(
  points: BreadthChartPoint[],
  isMobile: boolean,
  isToday: boolean
): { min: number; max: number; ticks: number[] } {
  const firstMin = points[0].minuteOfDay;
  const lastMin = points[points.length - 1].minuteOfDay;

  const min = Math.min(SESSION_OPEN_MIN, Math.floor(firstMin / 5) * 5);
  const sessionNearlyDone = !isToday || lastMin >= SESSION_CLOSE_MIN - 15;
  const max = sessionNearlyDone
    ? Math.max(SESSION_CLOSE_MIN, Math.ceil(lastMin / 5) * 5)
    : Math.max(min + 15, Math.ceil(lastMin / 5) * 5);

  const duration = Math.max(max - min, 15);
  const candidateSteps = isMobile ? [30, 60, 90, 120, 180] : [15, 30, 60, 120];
  const maxInteriorTicks = isMobile ? 4 : 7;
  const step =
    candidateSteps.find((s) => Math.floor(duration / s) <= maxInteriorTicks) ??
    candidateSteps[candidateSteps.length - 1];

  const minGap = Math.max(20, step * 0.45);
  const ticks: number[] = [];

  const firstAligned = Math.ceil(min / step) * step;
  for (let t = firstAligned; t <= max; t += step) {
    ticks.push(t);
  }

  // Anchor session open if it doesn't crowd the first aligned tick
  if (min <= SESSION_OPEN_MIN && (ticks.length === 0 || ticks[0] - SESSION_OPEN_MIN >= minGap)) {
    ticks.unshift(SESSION_OPEN_MIN);
  } else if (ticks.length === 0 || ticks[0] - min >= minGap) {
    ticks.unshift(min);
  }

  // Anchor session close (15:30) for full/past sessions if it doesn't crowd the last aligned tick
  const endAnchor = sessionNearlyDone && max >= SESSION_CLOSE_MIN ? SESSION_CLOSE_MIN : null;
  if (endAnchor !== null && endAnchor - ticks[ticks.length - 1] >= minGap) {
    ticks.push(endAnchor);
  }

  return { min, max, ticks };
}

function computeYAxis(points: BreadthChartPoint[]): { min: number; max: number; ticks: number[] } {
  let rawMin = Infinity;
  let rawMax = -Infinity;
  for (const p of points) {
    if (p.advances < rawMin) rawMin = p.advances;
    if (p.declines < rawMin) rawMin = p.declines;
    if (p.advances > rawMax) rawMax = p.advances;
    if (p.declines > rawMax) rawMax = p.declines;
  }

  if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
    return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
  }

  const span = Math.max(rawMax - rawMin, 40);
  const minClearance = span * 0.02;

  const candidateSteps = [25, 50, 100, 200, 250, 500, 1000];
  let step = candidateSteps[candidateSteps.length - 1];
  let min = 0;
  let max = 100;

  for (const s of candidateSteps) {
    let lo = Math.max(0, Math.floor(rawMin / s) * s);
    let hi = Math.ceil(rawMax / s) * s;
    if (rawMin - lo < minClearance && lo >= s) lo -= s;
    if (hi - rawMax < minClearance) hi += s;
    if ((hi - lo) / s <= 6) {
      step = s;
      min = lo;
      max = hi;
      break;
    }
    min = lo;
    max = hi;
  }

  const ticks: number[] = [];
  for (let v = min; v <= max; v += step) {
    ticks.push(v);
  }

  return { min, max, ticks };
}

const CustomTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) => {
  if (!active || !payload?.length) return null;
  const data = payload[0].payload;

  return (
    <div className="bg-tooltip/95 border border-border rounded-xl px-3.5 py-2.5 shadow-2xl backdrop-blur-md min-w-[172px]">
      <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-border text-xs">
        <span className="text-muted-foreground font-medium">Time</span>
        <span className="text-foreground font-mono font-semibold tabular-nums">{data.time}</span>
      </div>
      <div className="space-y-1 text-xs font-mono tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-subtle font-sans">
            <span className="w-2 h-2 rounded-full bg-gain" />
            Advances
          </span>
          <span className="font-bold text-gain">{data.advances.toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-subtle font-sans">
            <span className="w-2 h-2 rounded-full bg-negative-text" />
            Declines
          </span>
          <span className="font-bold text-negative-text">{data.declines.toLocaleString()}</span>
        </div>
        {data.unchanged > 0 && (
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground font-sans">
              <span className="w-2 h-2 rounded-full bg-disabled" />
              Unchanged
            </span>
            <span className="font-medium text-muted-foreground">{data.unchanged.toLocaleString()}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 pt-1 border-t border-border-subtle">
          <span className="text-muted-foreground font-sans">Net A/D</span>
          <span
            className={`font-bold ${
              data.netAdvances >= 0 ? 'text-gain' : 'text-negative-text'
            }`}
          >
            {data.netAdvances >= 0 ? `+${data.netAdvances.toLocaleString()}` : data.netAdvances.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span className="font-sans">A/D Ratio</span>
          <span className="font-semibold text-foreground">{data.adRatio.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
};

export default function IntradayMarketBreadthChart({
  points,
  breadth,
  date,
  isToday = false,
  loading = false,
}: IntradayMarketBreadthChartProps) {
  const isMobile = usePhoneLayout();

  // Filter to target IST date, prefer full-universe snapshots (total >= 3000), and attach IST minuteOfDay
  const chartPoints = useMemo<BreadthChartPoint[]>(() => {
    if (!points || points.length === 0) return [];
    let pts = points;
    if (date) {
      pts = pts.filter((p) => {
        try {
          return todayISTYmd(new Date(p.timestamp)) === date;
        } catch {
          return true;
        }
      });
    }
    const fullPoints = pts.filter((p) => p.total >= 3000);
    const selected = fullPoints.length > 0 ? fullPoints : pts;
    return selected
      .map((p) => ({ ...p, minuteOfDay: toISTMinuteOfDay(p) }))
      .sort((a, b) => a.minuteOfDay - b.minuteOfDay);
  }, [points, date]);

  const latest = chartPoints.length > 0 ? chartPoints[chartPoints.length - 1] : null;

  const activeSource = useMemo(() => {
    if (breadth && breadth.total >= 3000) return breadth;
    if (latest && latest.total >= 3000) return latest;
    return breadth || latest;
  }, [breadth, latest]);

  const xAxis = useMemo(
    () => (chartPoints.length > 0 ? computeTimeAxis(chartPoints, isMobile, isToday) : null),
    [chartPoints, isMobile, isToday]
  );

  const yAxis = useMemo(
    () => (chartPoints.length > 0 ? computeYAxis(chartPoints) : null),
    [chartPoints]
  );

  const advances = activeSource?.advances ?? 0;
  const declines = activeSource?.declines ?? 0;
  const unchanged = activeSource?.unchanged ?? 0;
  const total = activeSource?.total ?? advances + declines + unchanged;
  const advPercent = total > 0 ? Number(((advances / total) * 100).toFixed(1)) : 0;
  const decPercent = total > 0 ? Number(((declines / total) * 100).toFixed(1)) : 0;
  const unchPercent = total > 0 ? Math.max(0, Number(((unchanged / total) * 100).toFixed(1))) : 0;
  const adRatio =
    activeSource?.adRatio ?? (declines > 0 ? Number((advances / declines).toFixed(2)) : advances);
  const netAdvances = activeSource?.netAdvances ?? advances - declines;

  const equilibrium = latest ? Math.round((latest.advances + latest.declines) / 2) : null;
  const showEquilibrium =
    yAxis !== null && equilibrium !== null && equilibrium > yAxis.min && equilibrium < yAxis.max;

  if (loading && chartPoints.length === 0 && !breadth) {
    return <MarketChartFrame chart="breadth" />;
  }

  const hasCounts = advances > 0 || declines > 0;

  return (
    <MarketChartFrame chart="breadth">
      {/* Subtle Ambient Accent Glow */}
      <div
        className={`absolute -top-24 -right-24 w-48 h-48 rounded-full blur-3xl pointer-events-none opacity-10 ${
          netAdvances >= 0 ? 'bg-success' : 'bg-negative'
        }`}
      />

      <div>
        {/* Compact Header with Inline Breadth Stats */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-success/10 text-gain border border-success/20 shrink-0">
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
              <h3 className="font-semibold text-base md:text-lg text-foreground tracking-tight truncate">
                Market breadth
              </h3>
              {total > 0 && (
                <span className="text-xs text-muted-foreground font-mono tabular-nums shrink-0">
                  · <AnimatedNumber value={total} />
                  <span className="hidden sm:inline"> stocks</span>
                </span>
              )}
            </div>

            {hasCounts && (
              <span className="inline-flex sm:hidden items-baseline gap-1 font-mono tabular-nums shrink-0">
                <span className="text-muted-foreground font-sans text-[11px]">A/D</span>
                <span
                  className={`font-bold text-xs ${
                    adRatio >= 1 ? 'text-gain' : 'text-negative-text'
                  }`}
                >
                  {adRatio.toFixed(2)}
                </span>
              </span>
            )}
          </div>

          {hasCounts && (
            <div className="flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1 text-[11px] sm:text-xs font-mono tabular-nums">
              <span className="inline-flex items-center gap-1 sm:gap-1.5">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gain shrink-0" />
                <span className="font-bold text-gain">
                  <AnimatedNumber value={advances} />
                </span>
                <span className="text-muted-foreground font-sans">adv</span>
                <span className="text-gain/75">({advPercent}%)</span>
              </span>

              {unchanged > 0 && (
                <span className="inline-flex items-center gap-1 sm:gap-1.5 text-muted-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-disabled shrink-0" />
                  <span className="font-medium">
                    <AnimatedNumber value={unchanged} />
                  </span>
                  <span className="font-sans">unch</span>
                </span>
              )}

              <span className="inline-flex items-center gap-1 sm:gap-1.5">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-negative-text shrink-0" />
                <span className="font-bold text-negative-text">
                  <AnimatedNumber value={declines} />
                </span>
                <span className="text-muted-foreground font-sans">dec</span>
                <span className="text-negative-text/75">({decPercent}%)</span>
              </span>

              <span className="hidden sm:inline-block h-3.5 w-px bg-border" aria-hidden="true" />

              <span className="hidden sm:inline-flex items-baseline gap-1">
                <span className="text-muted-foreground font-sans text-[11px]">A/D</span>
                <span
                  className={`font-bold text-sm ${
                    adRatio >= 1 ? 'text-gain' : 'text-negative-text'
                  }`}
                >
                  {adRatio.toFixed(2)}
                </span>
              </span>
            </div>
          )}
        </div>

        {/* Slim Proportional Breadth Bar */}
        {hasCounts && total > 0 && (
          <div
            role="img"
            aria-label={`Advances ${advPercent}%, Unchanged ${unchPercent}%, Declines ${decPercent}%`}
            title={`Advances: ${advances.toLocaleString()} (${advPercent}%) · Unchanged: ${unchanged.toLocaleString()} (${unchPercent}%) · Declines: ${declines.toLocaleString()} (${decPercent}%)`}
            className="mt-2.5 h-1.5 w-full rounded-full overflow-hidden flex bg-muted"
          >
            <div
              className="h-full bg-gain transition-[width] duration-500 ease-out"
              style={{ width: `${advPercent}%` }}
            />
            {unchPercent > 0 && (
              <div
                className="h-full bg-disabled/80 transition-[width] duration-500 ease-out"
                style={{ width: `${unchPercent}%` }}
              />
            )}
            <div
              className="h-full bg-negative transition-[width] duration-500 ease-out"
              style={{ width: `${decPercent}%` }}
            />
          </div>
        )}

        {/* Tight-Domain Intraday Trend Chart */}
        {chartPoints.length > 0 && xAxis && yAxis ? (
          <div className="h-[210px] sm:h-[250px] md:h-[290px] w-full mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartPoints}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                {showEquilibrium && (
                  <ReferenceLine
                    y={equilibrium}
                    stroke="var(--axis-secondary)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.45}
                  />
                )}
                <XAxis
                  type="number"
                  dataKey="minuteOfDay"
                  scale="linear"
                  domain={[xAxis.min, xAxis.max]}
                  ticks={xAxis.ticks}
                  tickFormatter={formatMinuteOfDay}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--glass-edge)' }}
                  tick={{ fill: 'var(--axis)', fontSize: isMobile ? 10 : 11 }}
                  tickMargin={6}
                  allowDataOverflow={false}
                />
                <YAxis
                  width="auto"
                  domain={[yAxis.min, yAxis.max]}
                  ticks={yAxis.ticks}
                  tickFormatter={(v: number) => v.toLocaleString()}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--axis-secondary)', fontSize: isMobile ? 10 : 11 }}
                  tickMargin={6}
                  allowDecimals={false}
                />
                <Tooltip
                  content={<CustomTooltip />}
                  cursor={{ stroke: 'var(--input)', strokeWidth: 1, strokeDasharray: '3 3' }}
                />
                <Line
                  type="monotone"
                  dataKey="advances"
                  name="Advances"
                  stroke="var(--success)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{
                    r: 4,
                    fill: 'var(--success)',
                    stroke: 'var(--highlight)',
                    strokeWidth: 1.5,
                  }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="declines"
                  name="Declines"
                  stroke="var(--destructive)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{
                    r: 4,
                    fill: 'var(--destructive)',
                    stroke: 'var(--highlight)',
                    strokeWidth: 1.5,
                  }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[210px] sm:h-[250px] md:h-[290px] w-full flex flex-col items-center justify-center text-center p-4 border border-dashed border-border rounded-xl mt-3">
            <span className="text-xs text-muted-foreground mb-1 font-medium">
              Waiting for today&apos;s market snapshots...
            </span>
            <p className="text-[11px] text-dim max-w-xs">
              Today&apos;s session started at 09:15 AM IST. Snapshots will appear automatically.
            </p>
          </div>
        )}
      </div>
    </MarketChartFrame>
  );
}
