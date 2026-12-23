'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import type { IntradayBreadthPoint, NSEMarketBreadthData } from '@/app/actions/market-breadth';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowTrendUp } from '@fortawesome/free-solid-svg-icons';
import { todayISTYmd } from '@/lib/tz';

interface IntradayMarketBreadthChartProps {
  points: IntradayBreadthPoint[];
  breadth?: NSEMarketBreadthData | null;
  date?: string;
  isToday?: boolean;
  isLive?: boolean;
  loading?: boolean;
}

interface TooltipPayloadItem {
  dataKey: string;
  name: string;
  value: number;
  color: string;
  payload: IntradayBreadthPoint;
}

const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}) => {
  if (!active || !payload?.length) return null;
  const data = payload[0].payload;

  return (
    <div className="bg-tooltip/95 border border-border rounded-xl px-3.5 py-2.5 shadow-2xl backdrop-blur-md min-w-[170px]">
      <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-border text-xs">
        <span className="text-muted-foreground font-medium">Time</span>
        <span className="text-foreground font-mono font-semibold">{label || data.time}</span>
      </div>
      <div className="space-y-1 text-xs font-mono">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-subtle">
            <span className="w-2 h-2 rounded-full bg-gain" />
            Advances:
          </span>
          <span className="font-bold text-gain">{data.advances.toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-subtle">
            <span className="w-2 h-2 rounded-full bg-negative-text" />
            Declines:
          </span>
          <span className="font-bold text-negative-text">{data.declines.toLocaleString()}</span>
        </div>
        <div className="flex items-center justify-between gap-3 pt-1 border-t border-border-subtle">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2 h-2 rounded-full bg-chart-7-text" />
            Net A/D:
          </span>
          <span
            className={`font-bold ${
              data.netAdvances >= 0 ? 'text-gain' : 'text-negative-text'
            }`}
          >
            {data.netAdvances >= 0 ? `+${data.netAdvances}` : data.netAdvances}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span>A/D Ratio:</span>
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
  isToday,
  isLive,
  loading = false,
}: IntradayMarketBreadthChartProps) {
  // Filter points to ensure:
  // 1. Only points matching the target date are plotted (prevents cross-day bleeding)
  // 2. Full-market snapshots (total >= 3000) are preferred
  const validPoints = useMemo(() => {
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
    return fullPoints.length > 0 ? fullPoints : pts;
  }, [points, date]);

  // Latest point from intraday snapshots
  const latest = useMemo(() => {
    if (!validPoints || validPoints.length === 0) return null;
    return validPoints[validPoints.length - 1];
  }, [validPoints]);

  // Derive current breadth metrics: prefer whichever source has full universe (total >= 3000)
  const activeSource = useMemo(() => {
    if (breadth && breadth.total >= 3000) return breadth;
    if (latest && latest.total >= 3000) return latest;
    return breadth || latest;
  }, [breadth, latest]);

  const advances = activeSource?.advances ?? 0;
  const declines = activeSource?.declines ?? 0;
  const unchanged = activeSource?.unchanged ?? 0;
  const total = activeSource?.total ?? (advances + declines + unchanged);
  const advPercent = total > 0 ? Number(((advances / total) * 100).toFixed(1)) : 0;
  const decPercent = total > 0 ? Number(((declines / total) * 100).toFixed(1)) : 0;
  const unchPercent = total > 0 ? Number(((unchanged / total) * 100).toFixed(1)) : 0;
  const adRatio =
    activeSource?.adRatio ?? (declines > 0 ? Number((advances / declines).toFixed(2)) : advances);
  const netAdvances = activeSource?.netAdvances ?? (advances - declines);

  if (loading && (!validPoints || validPoints.length === 0) && !breadth) {
    return (
      <div className="bg-card-alt/60 border border-border-subtle rounded-2xl p-3 sm:p-5 md:p-6 h-[360px] sm:h-[480px] md:h-[580px] animate-pulse" />
    );
  }

  return (
    <div className="flex flex-col justify-between bg-card-alt/60 backdrop-blur-md border border-border rounded-2xl p-3 sm:p-5 md:p-6 shadow-xl relative overflow-hidden">
      {/* Background Accent Glow */}
      <div
        className={`absolute -top-20 -right-20 w-48 h-48 rounded-full blur-3xl pointer-events-none opacity-15 ${
          netAdvances >= 0 ? 'bg-success' : 'bg-negative'
        }`}
      />

      {/* Top Header: Title on Left, Stocks Count on Right */}
      <div>
        <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-border-subtle">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="p-1.5 rounded-lg bg-success/10 text-gain border border-success/20">
              <FontAwesomeIcon icon={faArrowTrendUp} className="w-3.5 h-3.5" />
            </div>
            <h3 className="font-semibold text-base md:text-lg text-foreground tracking-tight">
              Market breadth
            </h3>
            {date && !isToday && (
              <span className="text-[10px] sm:text-xs px-2 py-0.5 rounded-md bg-muted text-muted-foreground border border-border-subtle font-mono">
                {date}
              </span>
            )}
          </div>

          {/* Stocks count badge placed in top right */}
          {total > 0 && (
            <span className="text-xs px-2.5 py-1 rounded-lg bg-muted/80 text-subtle border border-border font-mono font-medium">
              {total.toLocaleString()} Stocks
            </span>
          )}
        </div>

        {/* Advances / A/D Ratio / Declines Stats Badges */}
        {(advances > 0 || declines > 0) && (
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3.5 my-2.5 sm:my-3.5">
            {/* Advances */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 py-1.5 sm:px-3.5 sm:py-2.5 rounded-xl bg-success/[0.07] border border-success/20 shadow-sm gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="w-2 h-2 rounded-full bg-gain shadow-[0_0_6px_color-mix(in_srgb,_var(--gain)_80%,_transparent)] shrink-0" />
                <span className="text-[11px] sm:text-xs font-medium text-subtle">Advances</span>
              </div>
              <div className="flex items-baseline gap-1 font-mono overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={advances}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="text-xs sm:text-base font-bold text-gain"
                  >
                    {advances.toLocaleString()}
                  </motion.span>
                </AnimatePresence>
                <span className="text-[10px] sm:text-xs text-gain/70 font-medium">
                  ({advPercent}%)
                </span>
              </div>
            </div>

            {/* A/D Ratio */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 py-1.5 sm:px-3.5 sm:py-2.5 rounded-xl bg-muted/60 border border-border shadow-sm gap-1">
              <span className="text-[11px] sm:text-xs font-medium text-subtle">A/D Ratio</span>
              <div className="flex items-baseline gap-1 font-mono overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={adRatio.toFixed(2)}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className={`text-xs sm:text-base font-bold ${
                      adRatio >= 1 ? 'text-gain' : 'text-negative-text'
                    }`}
                  >
                    {adRatio.toFixed(2)}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>

            {/* Declines */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 py-1.5 sm:px-3.5 sm:py-2.5 rounded-xl bg-negative/[0.07] border border-negative/20 shadow-sm gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="w-2 h-2 rounded-full bg-negative-text shadow-[0_0_6px_color-mix(in_srgb,_var(--negative-text)_80%,_transparent)] shrink-0" />
                <span className="text-[11px] sm:text-xs font-medium text-subtle">Declines</span>
              </div>
              <div className="flex items-baseline gap-1 font-mono overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={declines}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="text-xs sm:text-base font-bold text-negative-text"
                  >
                    {declines.toLocaleString()}
                  </motion.span>
                </AnimatePresence>
                <span className="text-[10px] sm:text-xs text-negative-text/70 font-medium">
                  ({decPercent}%)
                </span>
              </div>
            </div>
          </div>
        )}



        {/* Enlarged Intraday Trend Chart */}
        {validPoints && validPoints.length > 0 ? (
          <div className="h-[260px] sm:h-[340px] md:h-[460px] w-full mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={validPoints}
                margin={{ top: 16, right: 2, left: -24, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="time"
                  tickLine={false}
                  axisLine={{ stroke: 'var(--glass-edge)' }}
                  tick={{ fill: 'var(--axis)', fontSize: 11 }}
                  interval="preserveStartEnd"
                  minTickGap={30}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--axis-secondary)', fontSize: 11 }}
                  allowDecimals={false}
                />
                <Tooltip
                  content={<CustomTooltip />}
                  cursor={{ stroke: 'var(--input)', strokeWidth: 1 }}
                />
                <Line
                  type="monotone"
                  dataKey="advances"
                  name="Advances"
                  stroke="var(--success)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: 'var(--success)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="declines"
                  name="Declines"
                  stroke="var(--destructive)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: 'var(--destructive)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-[260px] sm:h-[340px] md:h-[460px] w-full flex flex-col items-center justify-center text-center p-4 border border-dashed border-border rounded-xl my-3">
            <span className="text-xs text-muted-foreground mb-1 font-medium">
              Waiting for today&apos;s market snapshots...
            </span>
            <p className="text-[11px] text-dim max-w-xs">
              Today&apos;s session started at 09:15 AM IST. Snapshots will appear automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
