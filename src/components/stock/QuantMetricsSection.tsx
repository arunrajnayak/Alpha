'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle } from '@/app/actions/stock-details';

interface QuantMetricsSectionProps {
  data: StockDetailsBundle;
}

export function TrailingReturnsCard({ data }: QuantMetricsSectionProps) {
  const returnsChartData = data.trailingReturns
    .filter(r => r.key !== '12M-1M' && r.key !== '9M' && r.pct !== null)
    .map(r => ({
      label: r.label,
      value: Number((r.pct ?? 0).toFixed(2)),
    }));

  // Compute clean, rounded Y-axis ticks always anchored at 0
  const { yDomain, yTicks } = (() => {
    if (returnsChartData.length === 0) {
      return { yDomain: [0, 100] as [number, number], yTicks: [0, 25, 50, 75, 100] };
    }
    const vals = returnsChartData.map(d => d.value);
    const rawMin = Math.min(0, ...vals);
    const rawMax = Math.max(0, ...vals);
    const rawSpan = Math.max(rawMax - rawMin, 10);
    const rawStep = rawSpan / 4;
    const mag = 10 ** Math.floor(Math.log10(rawStep));
    const norm = rawStep / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;

    const minTick = rawMin < 0 ? Math.floor(rawMin / step) * step : 0;
    const maxTick = rawMax > 0 ? Math.ceil((rawMax * 1.08) / step) * step : step;
    const ticks: number[] = [];
    for (let t = minTick; t <= maxTick + step * 0.01; t += step) {
      ticks.push(Math.round(t));
    }
    return { yDomain: [minTick, maxTick] as [number, number], yTicks: ticks };
  })();

  return (
    <div className="glass-card panel-body flex flex-col gap-3 h-full">
      <h2 className="panel-title">Trailing Absolute Returns</h2>

      {returnsChartData.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-10 text-xs text-muted-foreground">
          Insufficient historical price data for trailing returns.
        </div>
      ) : (
        <div className="h-[240px] sm:h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={returnsChartData} margin={{ top: 24, right: 8, left: -6, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: 'var(--muted-foreground)', fontSize: 11, fontWeight: 600 }}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis
                tick={{ fill: 'var(--dim)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={44}
                ticks={yTicks}
                domain={yDomain}
                tickFormatter={v => `${v}%`}
              />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Tooltip
                cursor={{ fill: 'color-mix(in srgb, var(--highlight) 4%, transparent)' }}
                formatter={v => [`${Number(v ?? 0) >= 0 ? '+' : ''}${Number(v ?? 0).toFixed(2)}%`, 'Return']}
                contentStyle={{
                  backgroundColor: 'var(--tooltip)',
                  borderColor: 'var(--border)',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={56}>
                {returnsChartData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.value >= 0 ? 'var(--gain)' : 'var(--loss)'} />
                ))}
                <LabelList
                  dataKey="value"
                  position="top"
                  content={(props) => {
                    const x = Number(props.x ?? 0);
                    const y = Number(props.y ?? 0);
                    const width = Number(props.width ?? 0);
                    const height = Number(props.height ?? 0);
                    const val = Number(props.value ?? 0);
                    const isPos = val >= 0;
                    // Keep labels above the top edge (0 baseline for negative bars) so they never collide with X-axis
                    const labelY = Math.min(y, y + height) - 6;
                    return (
                      <text
                        x={x + width / 2}
                        y={labelY}
                        textAnchor="middle"
                        fill={isPos ? 'var(--gain)' : 'var(--loss)'}
                        fontSize={11}
                        fontWeight={700}
                      >
                        {isPos ? '+' : ''}{val.toFixed(1)}%
                      </text>
                    );
                  }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function DmaLadderCard({ data }: QuantMetricsSectionProps) {
  const validDmas = data.dmaLadder.filter(d => d.value !== null && d.distancePct !== null);
  const aboveCount = validDmas.filter(d => d.above).length;
  const maxAbsDist = Math.max(
    10,
    ...validDmas.map(d => Math.abs(d.distancePct ?? 0))
  );

  const dotColorForPeriod = (period: number): string | null => {
    if (period === 50) return '#4caf50';
    if (period === 100) return '#0497a7';
    if (period === 200) return '#ff9800';
    return null;
  };

  return (
    <div className="glass-card panel-body flex flex-col gap-3 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Moving Averages</h2>
        {validDmas.length > 0 && (
          <span
            className={`text-[11px] font-semibold tabular-nums ${
              aboveCount >= 4
                ? 'text-gain'
                : aboveCount >= 2
                ? 'text-warning-text'
                : 'text-loss'
            }`}
          >
            {aboveCount}/{validDmas.length} above
          </span>
        )}
      </div>

      <div className="flex-1 flex flex-col justify-between divide-y divide-border-subtle">
        {data.dmaLadder.map(d => {
          const dist = d.distancePct ?? 0;
          const halfPct = d.value ? Math.min(48, (Math.abs(dist) / maxAbsDist) * 48) : 0;
          const dotColor = dotColorForPeriod(d.period);
          return (
            <div key={d.period} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
              <div className="flex items-center gap-2 w-18 shrink-0">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor ?? 'var(--dim)' }}
                />
                <span className="text-xs font-semibold text-foreground whitespace-nowrap">
                  {d.label}
                </span>
              </div>

              <span className="w-18 text-xs font-medium tabular-nums text-subtle text-right shrink-0">
                {d.value ? `₹${formatNumber(d.value, 0, 0)}` : '—'}
              </span>

              {/* Center-zero diverging bar: red left (below), green right (above) */}
              <div className="relative flex-1 h-1.5 rounded-full bg-raised hidden sm:block">
                <div className="absolute left-1/2 -top-0.5 -bottom-0.5 w-px bg-dim/50 -translate-x-1/2" />
                {d.value && halfPct > 0 && (
                  <div
                    className="absolute inset-y-0 rounded-full transition-all duration-500"
                    style={
                      d.above
                        ? { left: '50%', width: `${Math.max(2, halfPct)}%`, backgroundColor: 'var(--gain)' }
                        : { right: '50%', width: `${Math.max(2, halfPct)}%`, backgroundColor: 'var(--loss)' }
                    }
                  />
                )}
              </div>

              <span
                className={`ml-auto w-[68px] text-right text-[11px] font-bold tabular-nums shrink-0 ${
                  !d.value ? 'text-dim' : d.above ? 'text-gain' : 'text-loss'
                }`}
              >
                {!d.value ? '—' : `${d.above ? '▲' : '▼'} ${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function QuantMetricsSection({ data }: QuantMetricsSectionProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <TrailingReturnsCard data={data} />
      <DmaLadderCard data={data} />
    </div>
  );
}
