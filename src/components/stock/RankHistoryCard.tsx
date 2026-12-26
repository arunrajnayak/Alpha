'use client';

import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { WARNING_MAX_RANK, rankBand } from '@/lib/screener/rank-band';

interface RankPoint {
  date: string;
  rank: number;
  compositeScore: number;
}

interface RankHistoryCardProps {
  id?: string;
  rankHistory: RankPoint[];
  isCurrentlyRanked?: boolean;
}

const rankColors = { hold: 'var(--positive)', warning: 'var(--warning-text)', exit: 'var(--negative)' };
const rankText = { hold: 'text-gain', warning: 'text-warning-text', exit: 'text-negative-text' };

function fmtShort(s: string) {
  try {
    return format(parseISO(s), 'd MMM');
  } catch {
    return s;
  }
}

function fmtFull(s: string) {
  try {
    return format(parseISO(s), 'd MMM yyyy');
  } catch {
    return s;
  }
}

export default function RankHistoryCard({
  id,
  rankHistory,
  isCurrentlyRanked = true,
}: RankHistoryCardProps) {
  if (rankHistory.length < 2) return null;

  const ranks = rankHistory.map(r => r.rank);
  const lastPoint = rankHistory.at(-1) ?? null;
  const lastRecordedRank = lastPoint?.rank ?? null;
  const lastRecordedDate = lastPoint?.date ?? null;
  const currentRank = isCurrentlyRanked ? lastRecordedRank : null;
  const bestRank = ranks.length ? Math.min(...ranks) : null;
  const avgRank = ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null;
  const top50Days = ranks.filter(r => r <= 50).length;
  const maxRank = ranks.length ? Math.max(...ranks) + 15 : 100;

  // Always mark #50 (hold threshold) and #75 (warning/exit threshold) cleanly on Y-axis
  const yTicks = (() => {
    const step = maxRank <= 100 ? 25 : maxRank <= 220 ? 50 : 100;
    const set = new Set<number>([1]);
    if (maxRank >= 50) set.add(50);
    if (maxRank >= WARNING_MAX_RANK) set.add(WARNING_MAX_RANK);
    for (let t = step; t <= maxRank; t += step) {
      // Avoid crowding right next to 50 or 75
      if (Math.abs(t - 50) < 12 || Math.abs(t - WARNING_MAX_RANK) < 12) continue;
      set.add(t);
    }
    return Array.from(set).sort((a, b) => a - b);
  })();

  return (
    <div id={id} className="glass-card panel-body flex flex-col gap-2 sm:gap-3 scroll-mt-6 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">50-Day Momentum Rank History</h2>
        {!isCurrentlyRanked && (
          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-destructive/10 border border-destructive/25 text-[10px] font-semibold text-loss whitespace-nowrap"
            title={
              lastRecordedDate && lastRecordedRank !== null
                ? `Last ranked #${lastRecordedRank} on ${fmtFull(lastRecordedDate)} before falling out of filtered ranking`
                : 'Currently outside filtered ranking'
            }
          >
            <span className="w-1.5 h-1.5 rounded-full bg-loss" />
            Unranked{lastRecordedDate ? ` · last ${fmtShort(lastRecordedDate)}` : ''}
          </span>
        )}
      </div>

      <div className="h-40 sm:h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rankHistory} margin={{ top: 14, right: 14, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
            <ReferenceArea y1={0} y2={50} fill="color-mix(in srgb, var(--positive) 4%, transparent)" />
            {maxRank > 50 && (
              <ReferenceArea y1={50} y2={Math.min(maxRank, WARNING_MAX_RANK)} fill="color-mix(in srgb, var(--warning-text) 5%, transparent)" />
            )}
            {maxRank > WARNING_MAX_RANK && (
              <ReferenceArea y1={WARNING_MAX_RANK} y2={maxRank} fill="color-mix(in srgb, var(--negative) 4%, transparent)" />
            )}
            <XAxis
              dataKey="date"
              tickFormatter={fmtShort}
              tick={{ fill: 'var(--dim)', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              reversed
              domain={[0, maxRank]}
              ticks={yTicks}
              width={40}
              tick={({ x, y, payload }) => {
                const v = Number(payload?.value);
                const color =
                  v === 50
                    ? 'var(--warning-text)'
                    : v === WARNING_MAX_RANK
                    ? 'var(--negative-text)'
                    : 'var(--dim)';
                const weight = v === 50 || v === WARNING_MAX_RANK ? 700 : 400;
                return (
                  <text x={Number(x) - 4} y={Number(y) + 3} textAnchor="end" fill={color} fontSize={10} fontWeight={weight}>
                    #{v}
                  </text>
                );
              }}
              tickLine={false}
              axisLine={false}
            />
            <ReferenceLine y={50} stroke="var(--warning)" strokeDasharray="5 4" strokeOpacity={0.55} />
            {maxRank > WARNING_MAX_RANK && (
              <ReferenceLine y={WARNING_MAX_RANK} stroke="var(--negative)" strokeDasharray="5 4" strokeOpacity={0.45} />
            )}
            <Tooltip
              cursor={{ stroke: 'color-mix(in srgb, var(--highlight) 18%, transparent)', strokeWidth: 1, strokeDasharray: '3 3' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const rank = Number(payload[0]?.value);
                if (!Number.isFinite(rank)) return null;
                return (
                  <div className="bg-tooltip/95 border border-border rounded-xl px-2.5 py-2 shadow-xl backdrop-blur-md text-xs tabular-nums">
                    <div className="text-[10px] text-muted-foreground mb-0.5">{fmtFull(String(label))}</div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-subtle">Rank</span>
                      <span className={`font-bold ${rankText[rankBand(rank)]}`}>#{rank}</span>
                    </div>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="rank"
              fill={
                isCurrentlyRanked
                  ? 'color-mix(in srgb, var(--primary) 14%, transparent)'
                  : 'color-mix(in srgb, var(--dim) 14%, transparent)'
              }
              stroke="none"
              baseValue={maxRank}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="rank"
              stroke={
                !isCurrentlyRanked
                  ? 'var(--dim)'
                  : currentRank !== null
                  ? rankColors[rankBand(currentRank)]
                  : 'var(--primary)'
              }
              strokeWidth={2}
              strokeDasharray={!isCurrentlyRanked ? '4 3' : undefined}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-4 divide-x divide-border-subtle pt-2 sm:pt-3 border-t border-border-subtle text-center">
        <div className="px-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Current</div>
          <div className={`text-sm font-bold tabular-nums mt-0.5 ${currentRank !== null ? rankText[rankBand(currentRank)] : 'text-loss'}`}>
            {currentRank !== null ? `#${currentRank}` : 'Out'}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Best</div>
          <div className="text-sm font-bold tabular-nums text-gain mt-0.5">
            {bestRank !== null ? `#${bestRank}` : '—'}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Avg</div>
          <div className={`text-sm font-bold tabular-nums mt-0.5 ${avgRank !== null ? rankText[rankBand(avgRank)] : 'text-dim'}`}>
            {avgRank !== null ? `#${Math.round(avgRank)}` : '—'}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Top 50</div>
          <div className="text-sm font-bold tabular-nums text-foreground mt-0.5">
            {top50Days}d
          </div>
        </div>
      </div>
    </div>
  );
}
