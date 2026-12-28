'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBullseye, faClock, faXmark } from '@fortawesome/free-solid-svg-icons';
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
  filterHistoryByRange,
  ROLLING_WINDOW_SIZE,
  type ExitPointInput,
  type HistoryRange,
  type HistoryViewMode,
  type StatsModalMetric,
  type TradeStatsHistoryPoint,
} from '@/lib/finance/trade-stats-history';

interface TradeStatsHistoryModalProps {
  metric: StatsModalMetric | null;
  exits: ExitPointInput[];
  onClose: () => void;
}

const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '6M', label: '6M' },
  { value: '1Y', label: '1Y' },
  { value: 'ALL', label: 'ALL' },
];

const MODE_OPTIONS: { value: HistoryViewMode; label: string }[] = [
  { value: 'cumulative', label: 'Cumulative' },
  { value: 'rolling', label: `Rolling ${ROLLING_WINDOW_SIZE}` },
];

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
  mode: HistoryViewMode;
}

function HistoryTooltip({ active, payload, metric, mode }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const pt = payload[0].payload;
  const isCumulative = mode === 'cumulative';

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
            <span className="text-muted-foreground">
              {isCumulative ? 'Cumulative Avg' : `Last ${pt.rollingWindowSize} Avg`}
            </span>
            <span className="text-base font-bold tabular-nums text-warning-text">
              {(isCumulative ? pt.cumulativeAvgHoldDays : pt.rollingAvgHoldDays).toFixed(1)}d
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
      ) : (
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Winners</span>
            <span className="font-bold tabular-nums text-gain">
              {(isCumulative ? pt.cumulativeWinPct : pt.rollingWinPct).toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Losers</span>
            <span className="font-bold tabular-nums text-loss">
              {(isCumulative ? pt.cumulativeLossPct : pt.rollingLossPct).toFixed(1)}%
            </span>
          </div>
          {isCumulative && (
            <div className="flex items-center justify-between gap-4 text-[11px] text-dim">
              <span>Closed W / L</span>
              <span className="font-mono tabular-nums">
                {pt.winsCount} / {pt.lossesCount}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-border-subtle">
            <span className="font-semibold text-foreground truncate">{pt.symbol}</span>
            <span className={`font-semibold ${returnColor}`}>
              {pt.isWin ? 'WIN' : 'LOSS'} ({returnSign}{pt.tradeReturnPct.toFixed(1)}%)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TradeStatsHistoryModal({
  metric,
  exits,
  onClose,
}: TradeStatsHistoryModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const gradSuffix = useId().replace(/:/g, '');
  const [mode, setMode] = useState<HistoryViewMode>('cumulative');
  const [range, setRange] = useState<HistoryRange>('ALL');

  const allPoints = useMemo(() => buildTradeStatsHistory(exits), [exits]);
  const chartData = useMemo(() => filterHistoryByRange(allPoints, range), [allPoints, range]);

  // Open / close native <dialog> in sync with `metric`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (metric) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [metric]);

  // Fallback light-dismiss for browsers without native `closedby` (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) dialog.returnValue = '';
    onClose();
  };

  const summary = useMemo(() => {
    if (allPoints.length === 0) return null;
    const last = allPoints[allPoints.length - 1];
    const holdDays = allPoints.map(p => p.tradeHoldDays);
    const medianHold = computeMedian(holdDays);
    const shortest = Math.min(...holdDays);
    const longest = Math.max(...holdDays);
    const peakWinPct = Math.max(...allPoints.map(p => p.cumulativeWinPct));

    return {
      totalTrades: allPoints.length,
      currentAvgHold: last.cumulativeAvgHoldDays,
      medianHold,
      shortest,
      longest,
      currentWinPct: last.cumulativeWinPct,
      currentLossPct: last.cumulativeLossPct,
      winsCount: last.winsCount,
      lossesCount: last.lossesCount,
      peakWinPct,
    };
  }, [allPoints]);

  const isHolding = metric === 'avgHolding';
  const holdDataKey = mode === 'cumulative' ? 'cumulativeAvgHoldDays' : 'rollingAvgHoldDays';
  const winDataKey = mode === 'cumulative' ? 'cumulativeWinPct' : 'rollingWinPct';
  const lossDataKey = mode === 'cumulative' ? 'cumulativeLossPct' : 'rollingLossPct';

  const holdGradId = `avgHoldFill-${gradSuffix}`;
  const winGradId = `winFill-${gradSuffix}`;
  const lossGradId = `lossFill-${gradSuffix}`;

  const xTickInterval = Math.max(0, Math.floor(chartData.length / 7));

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="trade-stats-dialog m-auto w-[min(calc(100vw-1.5rem),56rem)] max-h-[calc(100dvh-2rem)] rounded-2xl border border-glass-edge bg-dialog text-foreground shadow-2xl p-0 backdrop:bg-overlay/75 backdrop:backdrop-blur-sm"
    >
      {metric && (
        <div className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-5 max-h-[calc(100dvh-2rem)] overflow-y-auto">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`size-10 shrink-0 rounded-xl flex items-center justify-center bg-gradient-to-br ${
                  isHolding
                    ? 'from-warning/20 to-warning/5'
                    : 'from-success/20 to-destructive/5'
                }`}
              >
                <FontAwesomeIcon
                  icon={isHolding ? faClock : faBullseye}
                  className={isHolding ? 'text-warning-text text-lg' : 'text-gain text-lg'}
                />
              </div>
              <div className="min-w-0">
                <h1
                  id={titleId}
                  className="text-lg sm:text-2xl font-bold tracking-tight text-foreground truncate"
                >
                  {isHolding ? 'Avg. Holding History' : 'Win / Loss Ratio History'}
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {mode === 'cumulative'
                    ? 'Running all-time metric across closed trades'
                    : `Rolling ${ROLLING_WINDOW_SIZE}-trade window across closed trades`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="p-2 text-dim hover:text-foreground rounded-xl hover:bg-glass-hover transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Close modal"
            >
              <FontAwesomeIcon icon={faXmark} className="w-5 h-5" />
            </button>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              className="inline-flex rounded-lg bg-glass-fill border border-border-subtle p-0.5"
              role="group"
              aria-label="Calculation mode"
            >
              {MODE_OPTIONS.map(opt => {
                const active = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMode(opt.value)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-glass-hover'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex rounded-lg bg-glass-fill border border-border-subtle p-0.5"
              role="group"
              aria-label="Date range"
            >
              {RANGE_OPTIONS.map(opt => {
                const active = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRange(opt.value)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-glass-hover text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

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
                      content={<HistoryTooltip metric="avgHolding" mode={mode} />}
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
                      dataKey={holdDataKey}
                      stroke="var(--warning-text)"
                      strokeWidth={2}
                      fill={`url(#${holdGradId})`}
                      fillOpacity={1}
                      activeDot={{ r: 5, fill: 'var(--warning-text)', stroke: 'var(--highlight)', strokeWidth: 1.5 }}
                    />
                  </ComposedChart>
                ) : (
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
                      content={<HistoryTooltip metric="winLoss" mode={mode} />}
                      cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                    />
                    <Area
                      type="monotone"
                      dataKey={winDataKey}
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
                      dataKey={lossDataKey}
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
                )}
              </ResponsiveContainer>
            </div>
          )}

          {/* Legend for Win / Loss */}
          {!isHolding && chartData.length > 0 && (
            <div className="flex items-center justify-center gap-6 -mt-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-1.5 rounded-full bg-gain" />
                Winners
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-1.5 rounded-full bg-loss" />
                Losers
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
              ) : (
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
              )}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
