'use client';

import { timings } from '@/lib/ui-motion';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { ChartLine as ShowChartIcon } from 'lucide-react';
import { rankBand, WARNING_MAX_RANK } from '@/lib/screener/rank-band';

import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { getRankHistory } from '@/app/actions/screener';

interface RankHistoryModalProps {
  symbol: string;
  companyName: string;
  rankType: 'filtered' | 'all';
  onClose: () => void;
  onOpenChart?: (symbol: string) => void;
}

type ChartPoint   = { dateStr: string; rank: number; dataLength: number };

const rankColors = { hold: 'var(--positive)', warning: 'var(--warning-text)', exit: 'var(--negative)' };
const rankText = { hold: 'text-gain', warning: 'text-warning-text', exit: 'text-negative-text' };
const rankClass = (rank: number | null) => rank === null ? 'text-muted-foreground' : rankText[rankBand(rank)];

function fmtShort(s: string) {
  try { return format(parseISO(s), 'd MMM'); } catch { return s; }
}
function fmtFull(s: string) {
  try { return format(parseISO(s), 'd MMM yyyy'); } catch { return s; }
}

// ── Tooltip ───────────────────────────────────────────────────────────────────

 
const RankTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  const entry = payload.find((p: { dataKey: string }) => p.dataKey === 'rank');
  const rank  = entry?.value as number | undefined;
  if (rank == null) return null;

  return (
    <div className="bg-tooltip/98 border border-border rounded-xl px-4 py-3.5 shadow-2xl backdrop-blur-md min-w-[140px]">
      <p className="text-[11px] text-muted-foreground mb-2.5 font-medium">{fmtFull(label)}</p>
      <span className={`text-xl font-bold tabular-nums leading-none ${rankText[rankBand(rank)]}`}>
        #{rank}
      </span>
    </div>
  );
};

// ── Dots ──────────────────────────────────────────────────────────────────────

 
const RankDot = (props: any) => {
  const { cx, cy, payload, index, dataLength } = props;
  if (cx == null || cy == null) return null;
  const color = rankColors[rankBand(payload.rank)];
  const isLast = index === dataLength - 1;

  if (isLast) {
    return (
      <g key="last-dot">
        <circle cx={cx} cy={cy} r={9} fill={color} fillOpacity={0.10}>
          <animate attributeName="r"            values="9;22;9"      dur="2.6s" repeatCount="indefinite" />
          <animate attributeName="fill-opacity" values="0.10;0;0.10" dur="2.6s" repeatCount="indefinite" />
        </circle>
        <circle cx={cx} cy={cy} r={6} fill={color} fillOpacity={0.16}>
          <animate attributeName="r"            values="6;13;6"         dur="2.6s" begin="0.3s" repeatCount="indefinite" />
          <animate attributeName="fill-opacity" values="0.16;0.03;0.16" dur="2.6s" begin="0.3s" repeatCount="indefinite" />
        </circle>
        <circle cx={cx} cy={cy} r={4} fill={color} stroke="color-mix(in srgb, var(--highlight) 40%, transparent)" strokeWidth={1.2} />
      </g>
    );
  }
  return null;
};

 
const RankActiveDot = (props: any) => {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null) return null;
  const color = rankColors[rankBand(payload.rank)];
  return (
    <g key="active-dot">
      <circle cx={cx} cy={cy} r={12} fill={color} fillOpacity={0.14} />
      <circle cx={cx} cy={cy} r={5}  fill={color} stroke="var(--highlight)" strokeWidth={1.5} />
    </g>
  );
};



// ── Stat Card ─────────────────────────────────────────────────────────────────

function Stat({
  label, value, sub, color = 'text-foreground', delay = 0,
}: { label: string; value: React.ReactNode; sub?: string; color?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: timings.reorder, delay, ease: 'easeOut' }}
      className="bg-muted/40 border border-highlight/[0.07] rounded-2xl px-3 py-3 sm:px-4 sm:py-4 flex flex-col gap-1"
    >
      <span className="text-[10px] font-semibold text-dim uppercase tracking-widest">{label}</span>
      <span className={`text-lg sm:text-2xl font-black tabular-nums leading-tight ${color}`}>{value}</span>
      {sub && <span className="text-[10px] text-dim">{sub}</span>}
    </motion.div>
  );
}

// ── Modal ─────────────────────────────────────────────────────────────────────

export default function RankHistoryModal({
  symbol, companyName, rankType, onClose, onOpenChart,
}: RankHistoryModalProps) {
  const { data: history = [], isPending: loading, error } = useQuery({
    queryKey: ['market', 'rank-history', symbol, rankType],
    queryFn: () => getRankHistory(symbol, rankType),
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
  });

  const ranks     = history.map(d => d.rank);
  const current   = ranks.at(-1) ?? null;
  const best      = ranks.length ? Math.min(...ranks) : null;
  const avgRank   = ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null;
  const top50Days = ranks.filter(r => r <= 50).length;
  const top50Pct  = ranks.length ? Math.round((top50Days / ranks.length) * 100) : 0;
  const maxRank   = ranks.length ? Math.max(...ranks) + 15 : 120;

  const n = Math.min(ranks.length, 7);
  const earlyAvg  = n > 0 ? ranks.slice(0,  n).reduce((a, b) => a + b, 0) / n : null;
  const recentAvg = n > 0 ? ranks.slice(-n).reduce((a, b) => a + b, 0) / n : null;
  const trend = earlyAvg !== null && recentAvg !== null
    ? earlyAvg - recentAvg > 2 ? 'improving' : recentAvg - earlyAvg > 2 ? 'worsening' : 'stable'
    : null;

  const chartData: ChartPoint[] = history.map(d => ({
    dateStr:    d.date,
    rank:       d.rank,
    dataLength: history.length,
  }));


  const yDomainMin  = -2;  // gives rank #1 dot breathing room at top
  const bestRank    = best ?? 1;
  const worstRank   = ranks.length ? Math.max(...ranks) : 100;

  // Gradient stops — objectBoundingBox via gradientTransform="rotate(90)".
  // offset 0 = top of bounding box (best rank), offset 1 = bottom.
  const stop = (limit: number, end: number) => end === bestRank
    ? Number(bestRank <= limit)
    : Math.max(0, Math.min(1, (limit - bestRank) / (end - bestRank)));
  const fillStop = stop(50, maxRank);
  const lineStop = stop(50, worstRank);
  const fillExit = stop(WARNING_MAX_RANK, maxRank);
  const lineExit = stop(WARNING_MAX_RANK, worstRank);

  // Rank volatility — std dev of ranks over history
  const rankMean   = ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : 0;
  const rankStdDev = ranks.length
    ? Math.sqrt(ranks.reduce((acc, r) => acc + Math.pow(r - rankMean, 2), 0) / ranks.length)
    : 0;
  // Normalize: std dev of ~35 = very volatile; cap at 100%
  const volatilityPct = Math.min(100, Math.round((rankStdDev / 35) * 100));
  const volatilityLabel =
    volatilityPct < 25 ? 'Stable'
    : volatilityPct < 50 ? 'Low'
    : volatilityPct < 70 ? 'Moderate'
    : volatilityPct < 85 ? 'High'
    : 'Very High';
  const volatilityColor =
    volatilityPct < 25 ? 'text-gain'
    : volatilityPct < 50 ? 'text-chart-6-text'
    : volatilityPct < 70 ? 'text-warning-text'
    : 'text-negative-text';
  const volatilityBarColor =
    volatilityPct < 25 ? 'var(--positive)'
    : volatilityPct < 50 ? 'var(--chart-6-text)'
    : volatilityPct < 70 ? 'var(--warning)'
    : 'var(--negative)';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="absolute inset-0 bg-overlay/75 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1,    y: 0  }}
          exit={{    opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: timings.panel, ease: 'easeOut' }}
          className="relative w-full max-w-4xl bg-tooltip border border-glass-edge rounded-2xl shadow-2xl overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
          <div className="p-4 sm:p-7 flex flex-col gap-4 sm:gap-6">

            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-2xl font-black text-foreground tracking-tight">{symbol}</h2>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-brand-secondary/20 text-brand-secondary-light border border-brand-secondary/25">
                    {rankType === 'filtered' ? 'Pre-filtered' : 'All stocks'}
                  </span>
                  {trend && (
                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                      trend === 'improving' ? 'bg-success/15 text-gain border-success/25'
                      : trend === 'worsening' ? 'bg-negative/15 text-negative-text border-negative/25'
                      : 'bg-dim/15 text-muted-foreground border-dim/20'
                    }`}>
                      {trend === 'improving' ? '\u2191 Improving' : trend === 'worsening' ? '\u2193 Worsening' : '\u2192 Stable'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mt-1.5">{companyName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <NextLink
                  href={`/stock/${encodeURIComponent(symbol)}`}
                  onClick={onClose}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-glass-fill hover:bg-glass-hover text-foreground border border-border text-xs font-semibold transition-colors"
                  title={`Open full ${symbol} details`}
                >
                  <span className="hidden sm:inline">Full details</span>
                  <span className="sm:hidden">Details</span>
                  <span aria-hidden="true">→</span>
                </NextLink>
                {onOpenChart && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChart(symbol);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-chart-7/10 hover:bg-chart-7/20 text-chart-7-text border border-chart-7/25 text-xs font-semibold transition-colors cursor-pointer"
                    title={`Open ${symbol} chart`}
                  >
                    <ShowChartIcon size={16} />
                    <span className="hidden sm:inline">Chart</span>
                  </button>
                )}
                <button onClick={onClose}
                  className="p-2 text-dim hover:text-foreground rounded-xl hover:bg-highlight/8 transition-colors shrink-0 cursor-pointer"
                  aria-label="Close">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Body */}
            {loading ? (
              <div className="h-[300px] sm:h-[460px] flex flex-col items-center justify-center gap-3">
                <div className="w-6 h-6 border-2 border-brand-secondary border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-dim">Loading history&hellip;</p>
              </div>
            ) : error ? (
              <div className="h-[300px] sm:h-[460px] flex items-center justify-center">
                <p className="text-sm text-loss">{error.message}</p>
              </div>
            ) : history.length === 0 ? (
              <div className="h-[300px] sm:h-[460px] flex items-center justify-center">
                <p className="text-sm text-dim">No ranking history found for {symbol}.</p>
              </div>
            ) : (
              <>
                {/* Chart */}
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: timings.reveal, delay: 0.05, ease: 'easeOut' }}
                  className="h-[260px] sm:h-[380px]"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 40, right: 28, left: 0, bottom: 4 }}>

                      <defs>
                        {/* Storybook pattern: gradientTransform="rotate(90)" makes gradient
                            vertical relative to element bounding box. No pixel coordinates. */}
                        <linearGradient id="rankFill" gradientTransform="rotate(90)">
                          <stop offset="0%"        stopColor="var(--positive)" stopOpacity={0.25} />
                          <stop offset={fillStop}   stopColor="var(--positive)" stopOpacity={0.08} />
                          <stop offset={fillStop}   stopColor={rankColors.warning} stopOpacity={0.08} />
                          <stop offset={fillExit}   stopColor={rankColors.warning} stopOpacity={0.08} />
                          <stop offset={fillExit}   stopColor="var(--negative)" stopOpacity={0.08} />
                          <stop offset="100%"       stopColor="var(--negative)" stopOpacity={0.25} />
                        </linearGradient>
                        <linearGradient id="rankStroke" gradientTransform="rotate(90)">
                          <stop offset="0%"         stopColor="var(--positive)" />
                          <stop offset={lineStop}    stopColor="var(--positive-text)" />
                          <stop offset={lineStop}    stopColor={rankColors.warning} />
                          <stop offset={lineExit}    stopColor={rankColors.warning} />
                          <stop offset={lineExit}    stopColor="var(--negative-text)" />
                          <stop offset="100%"        stopColor="var(--negative)" />
                        </linearGradient>
                        <linearGradient id="rankGlow" gradientTransform="rotate(90)">
                          <stop offset="0%"         stopColor="var(--positive)" stopOpacity={0.18} />
                          <stop offset={lineStop}    stopColor="var(--positive)" stopOpacity={0.18} />
                          <stop offset={lineStop}    stopColor={rankColors.warning} stopOpacity={0.18} />
                          <stop offset={lineExit}    stopColor={rankColors.warning} stopOpacity={0.18} />
                          <stop offset={lineExit}    stopColor="var(--negative)" stopOpacity={0.18} />
                          <stop offset="100%"        stopColor="var(--negative)" stopOpacity={0.18} />
                        </linearGradient>
                      </defs>

                      <ReferenceArea y1={yDomainMin} y2={50}      fill="color-mix(in srgb, var(--positive) 3%, transparent)"  stroke="none" ifOverflow="visible" />
                      {maxRank > 50 && <ReferenceArea y1={50} y2={Math.min(maxRank, WARNING_MAX_RANK)} fill="color-mix(in srgb, var(--warning-text) 5%, transparent)" stroke="none" />}
                      {maxRank > WARNING_MAX_RANK && <ReferenceArea y1={WARNING_MAX_RANK} y2={maxRank} fill="color-mix(in srgb, var(--negative) 3%, transparent)" stroke="none" />}

                      <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 4%, transparent)" vertical={false} />

                      <XAxis dataKey="dateStr" stroke="var(--popover)" tick={{ fill: 'var(--disabled)', fontSize: 10 }}
                        tickLine={false} axisLine={{ stroke: 'var(--popover)' }} tickFormatter={fmtShort}
                        interval={Math.max(1, Math.floor(chartData.length / 8))} />
                      <YAxis reversed domain={[yDomainMin, maxRank]} stroke="var(--popover)"
                        tick={{ fill: 'var(--disabled)', fontSize: 10 }} tickLine={false}
                        axisLine={{ stroke: 'var(--popover)' }} tickFormatter={v => v > 0 ? `#${v}` : ''}
                        width={40} allowDataOverflow />

                      <Tooltip content={<RankTooltip />} cursor={{ stroke: 'color-mix(in srgb, var(--highlight) 6%, transparent)', strokeWidth: 1 }} />

                      <ReferenceLine y={50} stroke="var(--warning)" strokeDasharray="6 4" strokeWidth={1.5} strokeOpacity={0.55} />

                      {best && best <= 50 && best !== current && best > 1 && (
                        <ReferenceLine y={best} stroke="var(--positive)" strokeDasharray="3 4" strokeWidth={1} strokeOpacity={0.35}
                          label={{ value: `Best #${best}`, position: 'insideTopRight', fill: 'var(--positive)', fontSize: 9, opacity: 0.6 }} />
                      )}

                      {/* Area fill — storybook pattern: gradientTransform="rotate(90)" */}
                      <Area
                        type="monotone"
                        dataKey="rank"
                        fill="url(#rankFill)"
                        fillOpacity={1}
                        stroke="none"
                        baseValue={maxRank}
                        isAnimationActive={false}
                        legendType="none"
                        dot={false}
                        activeDot={false}
                      />

                      {/* Glow line */}
                      <Line type="monotone" dataKey="rank"
                        stroke="url(#rankGlow)" strokeWidth={5} dot={false} activeDot={false}
                        isAnimationActive={false} legendType="none" />

                      {/* Main line */}
                      <Line
                        type="monotone"
                        dataKey="rank"
                        stroke="url(#rankStroke)"
                        strokeWidth={1.5}
                        fill="none"
                        isAnimationActive
                        animationDuration={800}
                        animationEasing="ease-out"
                        dot={(props: any) => (  
                          <RankDot {...props} dataLength={chartData.length} />
                        )}
                        activeDot={<RankActiveDot />}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </motion.div>

                {/* Stats + Volatility (5 cards in one row) */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
                  <Stat label="Current" value={current !== null ? <AnimatedNumber prefix="#" value={current} formatOptions={{ useGrouping: false, minimumFractionDigits: 0, maximumFractionDigits: 0 }} /> : '\u2014'}
                    color={rankClass(current)}
                    delay={0.15} />
                  <Stat label="Best Ever" value={best !== null ? <AnimatedNumber prefix="#" value={best} formatOptions={{ useGrouping: false, minimumFractionDigits: 0, maximumFractionDigits: 0 }} /> : '\u2014'}
                    color="text-gain" delay={0.22} />
                  <Stat label="Avg Rank" value={avgRank !== null ? <AnimatedNumber prefix="#" value={avgRank} formatOptions={{ useGrouping: false, minimumFractionDigits: 1, maximumFractionDigits: 1 }} /> : '\u2014'}
                    color={rankClass(avgRank)}
                    delay={0.29} />
                  <Stat label="In Top 50" value={<AnimatedNumber value={top50Days} suffix="d" />}
                    color={top50Pct >= 70 ? 'text-gain' : top50Pct >= 40 ? 'text-warning-text' : 'text-negative-text'}
                    delay={0.36} />

                  {/* Volatility — compact card matching other stats */}
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: timings.reorder, delay: 0.43, ease: 'easeOut' }}
                    className="col-span-2 sm:col-span-1 bg-muted/40 border border-highlight/[0.07] rounded-2xl px-3 py-3 sm:px-4 sm:py-4 flex flex-col gap-1.5"
                  >
                    <span className="text-[10px] font-semibold text-dim uppercase tracking-widest">Volatility</span>
                    <span className={`text-lg sm:text-2xl font-black tabular-nums leading-tight ${volatilityColor}`}>{volatilityLabel}</span>
                    {/* Mini bar */}
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 h-1 rounded-full bg-glass-fill overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${volatilityPct}%`, backgroundColor: volatilityBarColor }} />
                      </div>
                      <span className="text-[9px] text-dim tabular-nums whitespace-nowrap">{`\u03C3`}{rankStdDev.toFixed(0)}</span>
                    </div>
                  </motion.div>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
