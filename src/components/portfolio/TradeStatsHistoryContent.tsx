'use client';

import { useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildTradeStatsHistory,
  computeMedian,
  type ExitPointInput,
  type StatsModalMetric,
  type TradeStatsHistoryPoint,
} from '@/lib/finance/trade-stats-history';

function StatTile({
  label,
  value,
  sub,
  toneClass = 'text-foreground',
}: {
  label: string;
  value: string;
  sub?: string;
  toneClass?: string;
}) {
  return (
    <div className="bg-muted/40 border border-highlight/[0.07] rounded-2xl px-3 py-3 sm:px-4 sm:py-3.5 flex flex-col gap-1 min-w-0">
      <span className="text-[10px] font-semibold text-dim uppercase tracking-widest truncate">
        {label}
      </span>
      <span className={`text-lg sm:text-2xl font-bold tabular-nums leading-tight ${toneClass}`}>
        {value}
      </span>
      {sub && <span className="text-[11px] text-muted-foreground truncate">{sub}</span>}
    </div>
  );
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: TradeStatsHistoryPoint }>;
  metric: StatsModalMetric;
}

function HistoryTooltip({ active, payload, metric }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const pt = payload[0].payload;

  const returnSign = pt.tradeReturnPct > 0 ? '+' : '';
  const returnColor = pt.isWin ? 'text-gain' : 'text-loss';

  return (
    <div className="bg-tooltip/98 border border-border rounded-xl px-3.5 py-3 shadow-2xl backdrop-blur-md min-w-[200px]">
      <div className="flex items-center justify-between gap-3 mb-2 pb-1.5 border-b border-border-subtle">
        <span className="text-[11px] font-medium text-muted-foreground">{pt.dateLabel}</span>
        <span className="text-[10px] font-mono text-dim">#{pt.tradeIndex}</span>
      </div>

      {metric === 'avgHolding' ? (
        <div className="space-y-1.5 text-xs">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-muted-foreground">Cumulative Avg</span>
            <span className="text-base font-bold tabular-nums text-warning-text">
              {pt.cumulativeAvgHoldDays.toFixed(1)}d
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-border-subtle">
            <span className="font-semibold text-foreground truncate">{pt.symbol}</span>
            <span className="font-mono tabular-nums text-subtle shrink-0">
              {pt.tradeHoldDays}d{' '}
              <span className={returnColor}>
                ({returnSign}{pt.tradeReturnPct.toFixed(1)}%)
              </span>
            </span>
          </div>
        </div>
      ) : metric === 'winLoss' ? (
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Winners</span>
            <span className="font-bold tabular-nums text-gain">
              {pt.cumulativeWinPct.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Losers</span>
            <span className="font-bold tabular-nums text-loss">
              {pt.cumulativeLossPct.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-[11px] text-dim">
            <span>Closed W / L</span>
            <span className="font-mono tabular-nums">
              {pt.winsCount} / {pt.lossesCount}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-border-subtle">
            <span className="font-semibold text-foreground truncate">{pt.symbol}</span>
            <span className={`font-semibold ${returnColor}`}>
              {pt.isWin ? 'WIN' : 'LOSS'} ({returnSign}{pt.tradeReturnPct.toFixed(1)}%)
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Avg. Winner</span>
            <span className="font-bold tabular-nums text-positive-text">
              +{pt.cumulativeAvgWinnerGain.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Avg. Loser</span>
            <span className="font-bold tabular-nums text-negative-text">
              {pt.cumulativeAvgLoserLoss.toFixed(1)}%
            </span>
          </div>
          {pt.cumulativeAvgLoserLoss < 0 && (
            <div className="flex items-center justify-between gap-4 text-[11px] text-dim">
              <span>Payoff Ratio</span>
              <span className="font-mono tabular-nums">
                {(pt.cumulativeAvgWinnerGain / Math.abs(pt.cumulativeAvgLoserLoss)).toFixed(2)}x
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-border-subtle">
            <span className="font-semibold text-foreground truncate">{pt.symbol}</span>
            <span className={`font-semibold ${returnColor}`}>
              {returnSign}{pt.tradeReturnPct.toFixed(1)}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TradeStatsHistoryContent({ metric, exits }: {
  metric: StatsModalMetric;
  exits: ExitPointInput[];
}) {
  const gradSuffix = useId().replace(/:/g, '');

  const chartData = useMemo(() => buildTradeStatsHistory(exits), [exits]);

  const summary = useMemo(() => {
    if (chartData.length === 0) return null;
    const last = chartData[chartData.length - 1];
    const holdDays = chartData.map(p => p.tradeHoldDays);
    const medianHold = computeMedian(holdDays);
    const shortest = Math.min(...holdDays);
    const longest = Math.max(...holdDays);
    const peakWinPct = Math.max(...chartData.map(p => p.cumulativeWinPct));
    const bestTradeReturn = Math.max(...chartData.map(p => p.tradeReturnPct));
    const worstTradeReturn = Math.min(...chartData.map(p => p.tradeReturnPct));
    const payoffRatio = last.cumulativeAvgLoserLoss < 0
      ? last.cumulativeAvgWinnerGain / Math.abs(last.cumulativeAvgLoserLoss)
      : 0;

    return {
      totalTrades: chartData.length,
      currentAvgHold: last.cumulativeAvgHoldDays,
      medianHold,
      shortest,
      longest,
      currentWinPct: last.cumulativeWinPct,
      currentLossPct: last.cumulativeLossPct,
      winsCount: last.winsCount,
      lossesCount: last.lossesCount,
      peakWinPct,
      currentAvgWinnerGain: last.cumulativeAvgWinnerGain,
      currentAvgLoserLoss: last.cumulativeAvgLoserLoss,
      payoffRatio,
      bestTradeReturn,
      worstTradeReturn,
    };
  }, [chartData]);

  const isHolding = metric === 'avgHolding';
  const isWinLoss = metric === 'winLoss';
  const isGainLoss = metric === 'avgGainLoss';

  const holdGradId = `avgHoldFill-${gradSuffix}`;
  const winGradId = `winFill-${gradSuffix}`;
  const lossGradId = `lossFill-${gradSuffix}`;
  const avgWinGradId = `avgWinFill-${gradSuffix}`;
  const avgLossGradId = `avgLossFill-${gradSuffix}`;

  const xTickInterval = Math.max(0, Math.floor(chartData.length / 7));

  return (
    <>
      {/* Chart */}
      {chartData.length === 0 ? (
        <div className="h-[260px] sm:h-[340px] flex items-center justify-center rounded-xl border border-border-subtle bg-muted/20">
          <p className="text-sm text-muted-foreground">
            No closed trades found for this period.
          </p>
        </div>
      ) : (
        <div className="h-[260px] sm:h-[340px] w-full rounded-xl border border-border-subtle bg-card/40 p-2 sm:p-4">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            {isHolding ? (
              <ComposedChart
                data={chartData}
                margin={{ top: 14, right: 12, left: -8, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={holdGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--warning)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--warning)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortDate"
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border)' }}
                  interval={xTickInterval}
                />
                <YAxis
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={v => `${Math.round(v)}d`}
                  width={46}
                />
                <Tooltip
                  content={<HistoryTooltip metric="avgHolding" />}
                  cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                />
                {summary && (
                  <ReferenceLine
                    y={summary.currentAvgHold}
                    stroke="var(--warning-text)"
                    strokeDasharray="5 4"
                    strokeOpacity={0.55}
                    label={{
                      value: `Current ${Math.round(summary.currentAvgHold)}d`,
                      position: 'insideTopRight',
                      fill: 'var(--warning-text)',
                      fontSize: 10,
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="cumulativeAvgHoldDays"
                  stroke="var(--warning-text)"
                  strokeWidth={2}
                  fill={`url(#${holdGradId})`}
                  fillOpacity={1}
                  activeDot={{ r: 5, fill: 'var(--warning-text)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                />
              </ComposedChart>
            ) : isWinLoss ? (
              <AreaChart
                data={chartData}
                margin={{ top: 14, right: 12, left: -8, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={winGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--success)" stopOpacity={0.75} />
                    <stop offset="95%" stopColor="var(--gain)" stopOpacity={0.35} />
                  </linearGradient>
                  <linearGradient id={lossGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--destructive)" stopOpacity={0.55} />
                    <stop offset="95%" stopColor="var(--loss)" stopOpacity={0.28} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortDate"
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border)' }}
                  interval={xTickInterval}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={v => `${v}%`}
                  width={44}
                />
                <Tooltip
                  content={<HistoryTooltip metric="winLoss" />}
                  cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeWinPct"
                  name="Winners"
                  stackId="ratio"
                  stroke="var(--gain)"
                  strokeWidth={1.75}
                  fill={`url(#${winGradId})`}
                  fillOpacity={1}
                  activeDot={{ r: 4, fill: 'var(--gain)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeLossPct"
                  name="Losers"
                  stackId="ratio"
                  stroke="var(--loss)"
                  strokeWidth={1.5}
                  fill={`url(#${lossGradId})`}
                  fillOpacity={1}
                  activeDot={{ r: 4, fill: 'var(--loss)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                />
                <ReferenceLine
                  y={50}
                  stroke="var(--highlight)"
                  strokeDasharray="5 4"
                  strokeOpacity={0.45}
                  label={{
                    value: '50%',
                    position: 'insideTopRight',
                    fill: 'var(--muted-foreground)',
                    fontSize: 10,
                  }}
                />
              </AreaChart>
            ) : (
              <AreaChart
                data={chartData}
                margin={{ top: 14, right: 12, left: -4, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={avgWinGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--positive)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--positive)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id={avgLossGradId} x1="0" y1="1" x2="0" y2="0">
                    <stop offset="5%" stopColor="var(--negative)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--negative)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortDate"
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border)' }}
                  interval={xTickInterval}
                />
                <YAxis
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={v => `${v > 0 ? '+' : ''}${Math.round(v)}%`}
                  width={48}
                />
                <Tooltip
                  content={<HistoryTooltip metric="avgGainLoss" />}
                  cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                />
                <ReferenceLine
                  y={0}
                  stroke="var(--highlight)"
                  strokeDasharray="5 4"
                  strokeOpacity={0.45}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeAvgWinnerGain"
                  name="Avg. Winner"
                  stroke="var(--positive-text)"
                  strokeWidth={2}
                  fill={`url(#${avgWinGradId})`}
                  fillOpacity={1}
                  baseValue={0}
                  activeDot={{ r: 4, fill: 'var(--positive-text)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeAvgLoserLoss"
                  name="Avg. Loser"
                  stroke="var(--negative-text)"
                  strokeWidth={2}
                  fill={`url(#${avgLossGradId})`}
                  fillOpacity={1}
                  baseValue={0}
                  activeDot={{ r: 4, fill: 'var(--negative-text)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {/* Legend */}
      {!isHolding && chartData.length > 0 && (
        <div className="flex items-center justify-center gap-6 -mt-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <span className={`w-3 h-1.5 rounded-full ${isWinLoss ? 'bg-gain' : 'bg-positive-text'}`} />
            {isWinLoss ? 'Winners' : 'Avg. Winner'}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className={`w-3 h-1.5 rounded-full ${isWinLoss ? 'bg-loss' : 'bg-negative-text'}`} />
            {isWinLoss ? 'Losers' : 'Avg. Loser'}
          </span>
        </div>
      )}

      {/* Summary Stat Row */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          {isHolding ? (
            <>
              <StatTile
                label="Current Avg"
                value={`${Math.round(summary.currentAvgHold)}d`}
                sub={`${summary.totalTrades} closed trades`}
                toneClass="text-warning-text"
              />
              <StatTile
                label="Median Hold"
                value={`${Math.round(summary.medianHold)}d`}
                sub="typical trade"
              />
              <StatTile
                label="Shortest"
                value={`${summary.shortest}d`}
                sub="min closed trade"
              />
              <StatTile
                label="Longest"
                value={`${summary.longest}d`}
                sub="max closed trade"
              />
            </>
          ) : isWinLoss ? (
            <>
              <StatTile
                label="Win Rate"
                value={`${summary.currentWinPct.toFixed(1)}%`}
                sub={`peak ${summary.peakWinPct.toFixed(1)}%`}
                toneClass="text-gain"
              />
              <StatTile
                label="Loss Rate"
                value={`${summary.currentLossPct.toFixed(1)}%`}
                sub={`${summary.totalTrades} closed trades`}
                toneClass="text-loss"
              />
              <StatTile
                label="Winners"
                value={`${summary.winsCount}`}
                sub="profitable exits"
                toneClass="text-gain"
              />
              <StatTile
                label="Losers"
                value={`${summary.lossesCount}`}
                sub="losing exits"
                toneClass="text-loss"
              />
            </>
          ) : isGainLoss ? (
            <>
              <StatTile
                label="Avg. Winner"
                value={`+${summary.currentAvgWinnerGain.toFixed(1)}%`}
                sub={`best +${summary.bestTradeReturn.toFixed(1)}%`}
                toneClass="text-positive-text"
              />
              <StatTile
                label="Avg. Loser"
                value={`${summary.currentAvgLoserLoss.toFixed(1)}%`}
                sub={`worst ${summary.worstTradeReturn.toFixed(1)}%`}
                toneClass="text-negative-text"
              />
              <StatTile
                label="Payoff Ratio"
                value={summary.payoffRatio > 0 ? `${summary.payoffRatio.toFixed(2)}x` : '—'}
                sub="avg win / |avg loss|"
              />
              <StatTile
                label="Closed Trades"
                value={`${summary.totalTrades}`}
                sub={`${summary.winsCount}W / ${summary.lossesCount}L`}
              />
            </>
          ) : null}
        </div>
      )}
    </>
  );
}
