'use client';

import { showDetail } from '@/components/ui/revealDetail';
import { useEffect, useId, useMemo, useRef } from 'react';
import { Building2, X } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMarketCapAxisTick, formatMarketCapCr } from '@/lib/finance/market-cap';
import { formatMarketDate, todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';

export interface TotalMarketCapSnapshotPoint {
  date: Date | string;
  marketCap: number | null;
}

interface TotalMarketCapHistoryModalProps {
  open: boolean;
  data: TotalMarketCapSnapshotPoint[];
  currentTotalMarketCapCr: number;
  onClose: () => void;
}

interface ChartPoint {
  dateStr: string;
  dateLabel: string;
  shortDate: string;
  marketCapCr: number;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toShortMonthYear(value: Date | string): string {
  const full = formatMarketDate(value, 'MMM yyyy'); // e.g. "Aug 2024"
  const [mon, year] = full.split(' ');
  return year ? `${mon} ${year.slice(-2)}` : full;
}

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

function HistoryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const pt = payload[0].payload;

  return (
    <div className="bg-tooltip/98 border border-border rounded-xl px-3.5 py-3 shadow-2xl backdrop-blur-md min-w-[190px]">
      <div className="text-[11px] font-medium text-muted-foreground mb-1.5 pb-1.5 border-b border-border-subtle">
        {pt.dateLabel}
      </div>
      <div className="flex items-baseline justify-between gap-4 text-xs">
        <span className="text-muted-foreground">Total Mcap</span>
        <span className="text-base font-bold tabular-nums text-brand-secondary-text">
          {formatMarketCapCr(pt.marketCapCr, { compact: true })}
        </span>
      </div>
      <div className="text-[11px] text-dim tabular-nums text-right mt-0.5">
        {formatMarketCapCr(pt.marketCapCr)}
      </div>
    </div>
  );
}

export default function TotalMarketCapHistoryModal({
  open,
  data,
  currentTotalMarketCapCr,
  onClose,
}: TotalMarketCapHistoryModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const gradId = `totalMcapFill-${useId().replace(/:/g, '')}`;

  const { chartData, snapshotCount, hasSyntheticCurrent } = useMemo(() => {
    const points = (data ?? [])
      .filter((row): row is { date: Date | string; marketCap: number } => (row.marketCap ?? 0) > 0)
      .map((row) => {
        const d = toDate(row.date);
        return {
          ts: d.getTime(),
          dateStr: todayISTYmd(d),
          dateLabel: formatMarketDate(d, 'dd MMM yyyy'),
          shortDate: toShortMonthYear(d),
          marketCapCr: row.marketCap,
        };
      })
      .sort((a, b) => a.ts - b.ts);

    const dbSnapshotCount = points.length;
    let appendedCurrent = false;

    const todayKey = todayISTYmd();
    if (currentTotalMarketCapCr > 0) {
      const last = points[points.length - 1];
      if (!last || last.dateStr < todayKey) {
        const todayDate = utcMidnightOfISTDate(todayKey);
        points.push({
          ts: todayDate.getTime(),
          dateStr: todayKey,
          dateLabel: `${formatMarketDate(todayDate, 'dd MMM yyyy')} (Current)`,
          shortDate: toShortMonthYear(todayDate),
          marketCapCr: currentTotalMarketCapCr,
        });
        appendedCurrent = true;
      } else if (last.dateStr === todayKey) {
        last.marketCapCr = currentTotalMarketCapCr;
      }
    }

    return {
      chartData: points.map(({ dateStr, dateLabel, shortDate, marketCapCr }) => ({
        dateStr,
        dateLabel,
        shortDate,
        marketCapCr,
      })) as ChartPoint[],
      snapshotCount: dbSnapshotCount,
      hasSyntheticCurrent: appendedCurrent,
    };
  }, [data, currentTotalMarketCapCr]);

  const summary = useMemo(() => {
    if (chartData.length === 0) return null;
    const values = chartData.map((p) => p.marketCapCr);
    const peak = Math.max(...values);
    const low = Math.min(...values);
    const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
    const current = chartData[chartData.length - 1].marketCapCr;
    return {
      current,
      peak,
      low,
      avg,
      peakDate: chartData.find((p) => p.marketCapCr === peak)?.dateLabel,
      lowDate: chartData.find((p) => p.marketCapCr === low)?.dateLabel,
      weeks: snapshotCount,
      hasSyntheticCurrent,
    };
  }, [chartData, snapshotCount, hasSyntheticCurrent]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        showDetail(dialog);
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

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

  const xTickInterval = Math.max(0, Math.floor(chartData.length / 7));

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="trade-stats-dialog m-auto w-[min(calc(100vw-1.5rem),56rem)] max-h-[calc(100dvh-2rem)] rounded-2xl border border-glass-edge bg-dialog text-foreground shadow-2xl p-0 backdrop:bg-overlay/75 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-5 max-h-[calc(100dvh-2rem)] overflow-y-auto scroll-fade-y scroll-fade-[20px]">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-10 shrink-0 rounded-xl bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center">
                <Building2 className="size-[18px] text-brand-secondary-text" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 id={titleId} className="panel-title text-foreground truncate">
                  Total Market Cap History
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Weekly sum of market cap across portfolio holdings (historical weeks price-scaled from latest bhavcopy)
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="p-2 text-dim hover:text-foreground rounded-xl hover:bg-glass-hover transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Close modal"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          {/* Chart */}
          {chartData.length === 0 ? (
            <div className="h-[260px] sm:h-[340px] flex items-center justify-center rounded-xl border border-border-subtle bg-muted/20">
              <p className="text-sm text-muted-foreground">
                No historical market cap data available yet.
              </p>
            </div>
          ) : (
            <div className="h-[260px] sm:h-[340px] w-full rounded-xl border border-border-subtle bg-card/40 p-2 sm:p-4">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart data={chartData} margin={{ top: 14, right: 12, left: -4, bottom: 0 }}>
                  <defs>
                    <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--brand-secondary)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="var(--brand-secondary)" stopOpacity={0.02} />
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
                    tickFormatter={formatMarketCapAxisTick}
                    width={54}
                  />
                  <Tooltip
                    content={<HistoryTooltip />}
                    cursor={{ stroke: 'var(--border)', strokeWidth: 1 }}
                  />
                  {summary && (
                    <ReferenceLine
                      y={summary.current}
                      stroke="var(--brand-secondary-text)"
                      strokeDasharray="5 4"
                      strokeOpacity={0.55}
                      label={{
                        value: `Current ${formatMarketCapCr(summary.current, { compact: true })}`,
                        position: 'insideTopRight',
                        fill: 'var(--brand-secondary-text)',
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="marketCapCr"
                    stroke="var(--brand-secondary-text)"
                    strokeWidth={2}
                    fill={`url(#${gradId})`}
                    fillOpacity={1}
                    activeDot={{
                      r: 5,
                      fill: 'var(--brand-secondary-text)',
                      stroke: 'var(--highlight)',
                      strokeWidth: 1.5,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Summary Stat Row */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              <StatTile
                label="Current"
                value={formatMarketCapCr(summary.current, { compact: true })}
                sub={formatMarketCapCr(summary.current)}
                toneClass="text-brand-secondary-text"
              />
              <StatTile
                label="Peak"
                value={formatMarketCapCr(summary.peak, { compact: true })}
                sub={summary.peakDate}
              />
              <StatTile
                label="Low"
                value={formatMarketCapCr(summary.low, { compact: true })}
                sub={summary.lowDate}
              />
              <StatTile
                label="Average"
                value={formatMarketCapCr(summary.avg, { compact: true })}
                sub={
                  summary.hasSyntheticCurrent
                    ? `${summary.weeks} weekly + current`
                    : `${summary.weeks} weekly ${summary.weeks === 1 ? 'snapshot' : 'snapshots'}`
                }
              />
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
