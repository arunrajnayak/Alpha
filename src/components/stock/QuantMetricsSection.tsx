'use client';

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle } from '@/app/actions/stock-details';
import RankHistoryCard from './RankHistoryCard';

interface QuantMetricsSectionProps {
  data: StockDetailsBundle;
}

export default function QuantMetricsSection({ data }: QuantMetricsSectionProps) {
  const returnsChartData = data.trailingReturns
    .filter(r => r.pct !== null)
    .map(r => ({
      label: r.label,
      value: Number((r.pct ?? 0).toFixed(2)),
    }));

  return (
    <div className="space-y-4">
      {/* 1. Trailing Returns Chart + Matrix */}
      <div className="glass-card panel-body space-y-4">
        <div>
          <h2 className="panel-title">Trailing Absolute Returns</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Includes academic 12M-1M skip-month momentum window
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {data.trailingReturns.map(item => (
            <div
              key={item.key}
              className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-2.5 py-2.5 text-center"
            >
              <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">{item.label}</div>
              <div
                className={`text-sm font-bold tabular-nums mt-0.5 ${
                  item.pct === null ? 'text-dim' : item.pct >= 0 ? 'text-gain' : 'text-loss'
                }`}
              >
                {item.pct === null ? '—' : `${item.pct >= 0 ? '+' : ''}${item.pct.toFixed(1)}%`}
              </div>
            </div>
          ))}
        </div>

        {returnsChartData.length > 0 && (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={returnsChartData} margin={{ top: 10, right: 8, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={v => `${v}%`} />
                <ReferenceLine y={0} stroke="var(--border)" />
                <Tooltip
                  formatter={v => `${Number(v ?? 0).toFixed(2)}%`}
                  contentStyle={{
                    backgroundColor: 'var(--tooltip)',
                    borderColor: 'var(--border)',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {returnsChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.value >= 0 ? 'var(--gain)' : 'var(--loss)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 2. Multi-period Sharpe, Volatility, RSI & Positive Days */}
      <div className="glass-card panel-body space-y-3">
        <div>
          <h2 className="panel-title">Sharpe, Volatility & RSI Matrix</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Annualized risk-adjusted performance across rolling momentum windows (3M uses 1M skip)
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b border-border text-[10px] uppercase tracking-wider text-dim">
                <th className="text-left py-2 pr-4 font-semibold">Metric</th>
                {data.multiPeriodQuant.map(m => (
                  <th key={m.key} className="text-right py-2 px-3 font-semibold">{m.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-foreground">Sharpe Ratio</td>
                {data.multiPeriodQuant.map(m => (
                  <td
                    key={m.key}
                    className={`py-2.5 px-3 text-right font-bold ${
                      m.sharpe === null
                        ? 'text-dim'
                        : m.sharpe >= 1.5
                        ? 'text-gain'
                        : m.sharpe >= 0.5
                        ? 'text-warning-text'
                        : 'text-loss'
                    }`}
                  >
                    {m.sharpe === null ? '—' : m.sharpe.toFixed(2)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-foreground">Volatility (Ann.)</td>
                {data.multiPeriodQuant.map(m => (
                  <td key={m.key} className="py-2.5 px-3 text-right text-subtle">
                    {m.volatilityPct === null ? '—' : `${m.volatilityPct.toFixed(1)}%`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-foreground">Wilder RSI</td>
                {data.multiPeriodQuant.map(m => (
                  <td
                    key={m.key}
                    className={`py-2.5 px-3 text-right font-semibold ${
                      m.rsi === null
                        ? 'text-dim'
                        : m.rsi >= 70
                        ? 'text-warning-text'
                        : m.rsi <= 30
                        ? 'text-gain'
                        : 'text-subtle'
                    }`}
                  >
                    {m.rsi === null ? '—' : m.rsi.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-semibold text-foreground">Positive Days</td>
                {data.multiPeriodQuant.map(m => (
                  <td key={m.key} className="py-2.5 px-3 text-right text-subtle">
                    {m.positiveDaysPct === null ? '—' : `${m.positiveDaysPct.toFixed(1)}%`}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. DMA Ladder + Market Quality */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="glass-card panel-body lg:col-span-7 space-y-3">
          <h2 className="panel-title">Moving Averages Ladder</h2>
          <div className="space-y-2.5">
            {data.dmaLadder.map(d => {
              const dist = d.distancePct ?? 0;
              const barW = Math.min(100, Math.abs(dist) * 2.5);
              return (
                <div
                  key={d.period}
                  className="flex items-center gap-3 rounded-xl bg-muted/40 border border-highlight/[0.05] px-3 py-2.5"
                >
                  <span className="w-16 text-xs font-bold text-foreground shrink-0">{d.label}</span>
                  <span className="w-24 text-xs font-semibold tabular-nums text-subtle shrink-0">
                    {d.value ? `₹${formatNumber(d.value, 2)}` : '—'}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-raised overflow-hidden hidden sm:block">
                    {d.value && (
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${barW}%`,
                          backgroundColor: d.above ? 'var(--gain)' : 'var(--loss)',
                        }}
                      />
                    )}
                  </div>
                  <span
                    className={`ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full border tabular-nums shrink-0 ${
                      !d.value
                        ? 'bg-glass-fill text-dim border-border'
                        : d.above
                        ? 'bg-success/15 text-gain border-success/25'
                        : 'bg-destructive/15 text-loss border-destructive/25'
                    }`}
                  >
                    {!d.value ? 'N/A' : `${d.above ? 'Above' : 'Below'} ${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="glass-card panel-body lg:col-span-5 space-y-3">
          <h2 className="panel-title">Market Quality & Circuits</h2>
          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.05] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">6M Median TO</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {data.marketQuality.medianTurnover6mCr !== null
                  ? `₹${data.marketQuality.medianTurnover6mCr.toFixed(1)} Cr`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.05] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">1Y Median TO</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {data.marketQuality.medianTurnover1yCr !== null
                  ? `₹${data.marketQuality.medianTurnover1yCr.toFixed(1)} Cr`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.05] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Circuit Band</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {data.marketQuality.circuitBandPct ? `${data.marketQuality.circuitBandPct}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.05] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">1Y Pos. Days</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {data.marketQuality.positiveDays1yPct !== null
                  ? `${data.marketQuality.positiveDays1yPct.toFixed(1)}%`
                  : '—'}
              </div>
            </div>
          </div>

          {data.marketQuality.hasCircuitData && (
            <div className="pt-2 border-t border-border-subtle space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">
                Circuit Hit Frequency (Upper / Lower)
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
                {(['1M', '3M', '6M', '1Y'] as const).map(w => (
                  <div key={w} className="rounded-lg bg-muted/30 py-1.5 border border-border-subtle">
                    <div className="text-[10px] text-dim">{w}</div>
                    <div className="font-bold">
                      <span className="text-gain">{data.marketQuality.upperCircuitHits[w]}</span>
                      <span className="text-dim mx-0.5">/</span>
                      <span className="text-loss">{data.marketQuality.lowerCircuitHits[w]}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4. Embedded 50-Day Rank History Card */}
      <RankHistoryCard rankHistory={data.rankHistory} />
    </div>
  );
}
