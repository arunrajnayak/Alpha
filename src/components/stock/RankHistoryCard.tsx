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

export default function RankHistoryCard({ id, rankHistory }: RankHistoryCardProps) {
  if (rankHistory.length < 2) return null;

  const ranks = rankHistory.map(r => r.rank);
  const currentRank = ranks.at(-1) ?? null;
  const bestRank = ranks.length ? Math.min(...ranks) : null;
  const avgRank = ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null;
  const top50Days = ranks.filter(r => r <= 50).length;
  const maxRank = ranks.length ? Math.max(...ranks) + 15 : 100;

  const rankMean = avgRank ?? 0;
  const rankStdDev =
    ranks.length > 1
      ? Math.sqrt(ranks.reduce((acc, r) => acc + (r - rankMean) ** 2, 0) / ranks.length)
      : 0;
  const volatilityPct = Math.min(100, Math.round((rankStdDev / 35) * 100));
  const volatilityLabel =
    volatilityPct < 25 ? 'Stable' : volatilityPct < 50 ? 'Low' : volatilityPct < 70 ? 'Moderate' : volatilityPct < 85 ? 'High' : 'Very High';
  const volatilityColor =
    volatilityPct < 25 ? 'text-gain' : volatilityPct < 50 ? 'text-chart-6-text' : volatilityPct < 70 ? 'text-warning-text' : 'text-negative-text';

  return (
    <div id={id} className="glass-card panel-body space-y-4 scroll-mt-16">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="panel-title">50-Day Momentum Rank History</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Hold ≤ #50 · Warning 51–{WARNING_MAX_RANK} · Exit &gt; #{WARNING_MAX_RANK}
          </p>
        </div>
        {currentRank !== null && (
          <span
            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border tabular-nums ${
              rankBand(currentRank) === 'hold'
                ? 'bg-success/10 text-gain border-success/25'
                : rankBand(currentRank) === 'warning'
                ? 'bg-warning/10 text-warning-text border-warning/25'
                : 'bg-negative/10 text-negative-text border-negative/25'
            }`}
          >
            Current #{currentRank}
          </span>
        )}
      </div>

      <div className="h-[240px] w-full">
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
              width={38}
              tick={{ fill: 'var(--dim)', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={v => (v > 0 ? `#${v}` : '')}
            />
            <ReferenceLine y={50} stroke="var(--warning)" strokeDasharray="5 4" strokeOpacity={0.55} />
            <Tooltip
              labelFormatter={l => fmtFull(String(l))}
              formatter={v => [`#${v}`, 'Rank']}
              contentStyle={{
                backgroundColor: 'var(--tooltip)',
                borderColor: 'var(--border)',
                borderRadius: '0.75rem',
                fontSize: '12px',
              }}
            />
            <Area
              type="monotone"
              dataKey="rank"
              fill="color-mix(in srgb, var(--primary) 14%, transparent)"
              stroke="none"
              baseValue={maxRank}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="rank"
              stroke={currentRank !== null ? rankColors[rankBand(currentRank)] : 'var(--primary)'}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
        <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] py-2.5 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Current</div>
          <div className={`text-base font-bold tabular-nums ${currentRank !== null ? rankText[rankBand(currentRank)] : 'text-dim'}`}>
            {currentRank !== null ? `#${currentRank}` : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] py-2.5 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Best (50d)</div>
          <div className="text-base font-bold tabular-nums text-gain">
            {bestRank !== null ? `#${bestRank}` : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] py-2.5 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Avg (50d)</div>
          <div className={`text-base font-bold tabular-nums ${avgRank !== null ? rankText[rankBand(avgRank)] : 'text-dim'}`}>
            {avgRank !== null ? `#${avgRank.toFixed(1)}` : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] py-2.5 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">In Top 50</div>
          <div className="text-base font-bold tabular-nums text-foreground">
            {top50Days}d
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl bg-muted/40 border border-highlight/[0.06] py-2.5 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Volatility</div>
          <div className={`text-base font-bold tabular-nums ${volatilityColor}`}>
            {volatilityLabel}
          </div>
        </div>
      </div>
    </div>
  );
}
