'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
  ReferenceDot,
  CartesianGrid,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChartLine,
  faXmark,
  faArrowsLeftRight,
  faCircleDot,
} from '@fortawesome/free-solid-svg-icons';
import { getStockCandles } from '@/app/actions/chart';
import { todayISTYmd } from '@/lib/tz';
import { formatNumber } from '@/lib/format';
import { computeSelectionStats, type DailyCandle } from '@/lib/stock-details/metrics';
import type { StockTradeRow } from '@/app/actions/stock-details';

export type RangeTimeframe = '1D' | '1W' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '3Y' | '5Y' | 'ALL';

const TIMEFRAMES: RangeTimeframe[] = ['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', 'ALL'];

interface ChartPoint {
  date: string;
  label: string;
  close: number;
  high: number;
  low: number;
  volume: number;
  trade?: 'BUY' | 'SELL' | 'BOTH';
}

interface InteractiveRangeChartProps {
  symbol: string;
  dailyCandles: DailyCandle[];
  livePrice: number;
  previousClose: number | null;
  trades: StockTradeRow[];
  privacyMode: boolean;
  onOpenAdvancedChart: () => void;
}

function formatAxisDate(dateStr: string, tf: RangeTimeframe): string {
  if (tf === '1D') {
    // Expects HH:mm label already for intraday
    return dateStr.length <= 5 ? dateStr : dateStr.slice(11, 16) || dateStr;
  }
  try {
    const d = parseISO(dateStr.slice(0, 10));
    if (tf === '1W' || tf === '1M' || tf === '3M') return format(d, 'd MMM');
    if (tf === '6M' || tf === 'YTD' || tf === '1Y') return format(d, 'MMM yy');
    return format(d, 'yyyy');
  } catch {
    return dateStr;
  }
}

function formatFullDate(dateStr: string, tf: RangeTimeframe): string {
  if (tf === '1D') return dateStr;
  try {
    return format(parseISO(dateStr.slice(0, 10)), 'd MMM yyyy');
  } catch {
    return dateStr;
  }
}

function sliceCandlesForTimeframe(candles: DailyCandle[], tf: RangeTimeframe): DailyCandle[] {
  if (candles.length === 0) return [];
  if (tf === 'ALL') return candles;
  const lastDate = candles[candles.length - 1].date;
  const lastMs = Date.parse(lastDate + 'T00:00:00Z');

  if (tf === 'YTD') {
    const yearStart = `${lastDate.slice(0, 4)}-01-01`;
    const filtered = candles.filter(c => c.date >= yearStart);
    return filtered.length >= 2 ? filtered : candles.slice(-2);
  }

  const daysBack: Record<Exclude<RangeTimeframe, '1D' | 'YTD' | 'ALL'>, number> = {
    '1W': 7,
    '1M': 30,
    '3M': 91,
    '6M': 182,
    '1Y': 365,
    '3Y': 365 * 3,
    '5Y': 365 * 5,
  };

  const cutoffMs = lastMs - daysBack[tf as keyof typeof daysBack] * 86_400_000;
  const cutoffYmd = new Date(cutoffMs).toISOString().slice(0, 10);
  const filtered = candles.filter(c => c.date >= cutoffYmd);
  return filtered.length >= 2 ? filtered : candles.slice(-Math.min(candles.length, 5));
}

export default function InteractiveRangeChart({
  symbol,
  dailyCandles,
  livePrice,
  previousClose,
  trades,
  privacyMode,
  onOpenAdvancedChart,
}: InteractiveRangeChartProps) {
  const [timeframe, setTimeframe] = useState<RangeTimeframe>('1Y');
  const [showTrades, setShowTrades] = useState(true);
  const [intradayPoints, setIntradayPoints] = useState<ChartPoint[] | null>(null);
  const [extendedDaily, setExtendedDaily] = useState<DailyCandle[] | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);

  // Drag-to-select state (indices into `points`)
  const [selStart, setSelStart] = useState<number | null>(null);
  const [selEnd, setSelEnd] = useState<number | null>(null);
  const isDraggingRef = useRef(false);
  const dragAnchorRef = useRef<number | null>(null);
  const chartBoxRef = useRef<HTMLDivElement | null>(null);

  // Clear selection on Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelStart(null);
        setSelEnd(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Load 1D intraday or 5Y/ALL extended candles on demand
  useEffect(() => {
    let cancelled = false;

    if (timeframe === '1D' && intradayPoints === null) {
      setLoadingRemote(true);
      const today = todayISTYmd();
      const fromObj = new Date(today + 'T00:00:00Z');
      fromObj.setUTCDate(fromObj.getUTCDate() - 5);
      const fromDate = fromObj.toISOString().slice(0, 10);

      getStockCandles(symbol, '5minute', fromDate, today)
        .then(raw => {
          if (cancelled) return;
          if (!raw.length) {
            setIntradayPoints([]);
            return;
          }
          // Keep latest trading session date
          const latestDay = (() => {
            const last = raw[raw.length - 1];
            const sec = typeof last.time === 'number' ? last.time : 0;
            return new Date(sec * 1000).toISOString().slice(0, 10);
          })();

          const pts: ChartPoint[] = raw
            .filter(c => {
              const sec = typeof c.time === 'number' ? c.time : 0;
              return new Date(sec * 1000).toISOString().slice(0, 10) === latestDay;
            })
            .map(c => {
              const sec = typeof c.time === 'number' ? c.time : 0;
              const iso = new Date(sec * 1000).toISOString();
              const hhmm = iso.slice(11, 16);
              return {
                date: `${latestDay} ${hhmm}`,
                label: hhmm,
                close: c.close,
                high: c.high,
                low: c.low,
                volume: c.volume,
              };
            });
          setIntradayPoints(pts);
        })
        .catch(() => {
          if (!cancelled) setIntradayPoints([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingRemote(false);
        });
    } else if ((timeframe === '5Y' || timeframe === 'ALL') && extendedDaily === null && dailyCandles.length < 1100) {
      setLoadingRemote(true);
      const today = todayISTYmd();
      const fromObj = new Date(today + 'T00:00:00Z');
      fromObj.setUTCFullYear(fromObj.getUTCFullYear() - 10);
      const fromDate = fromObj.toISOString().slice(0, 10);

      getStockCandles(symbol, 'day', fromDate, today)
        .then(raw => {
          if (cancelled) return;
          const mapped: DailyCandle[] = raw
            .map(c => ({
              date: String(c.time).slice(0, 10),
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
              volume: c.volume,
            }))
            .sort((a, b) => a.date.localeCompare(b.date));
          if (mapped.length > dailyCandles.length) {
            setExtendedDaily(mapped);
          } else {
            setExtendedDaily(dailyCandles);
          }
        })
        .catch(() => {
          if (!cancelled) setExtendedDaily(dailyCandles);
        })
        .finally(() => {
          if (!cancelled) setLoadingRemote(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [timeframe, symbol, intradayPoints, extendedDaily, dailyCandles]);

  // Trade markers map (date -> BUY/SELL/BOTH)
  const tradeMap = useMemo(() => {
    const map = new Map<string, 'BUY' | 'SELL' | 'BOTH'>();
    for (const t of trades) {
      if (t.type !== 'BUY' && t.type !== 'SELL') continue;
      const existing = map.get(t.date);
      if (!existing) map.set(t.date, t.type);
      else if (existing !== t.type) map.set(t.date, 'BOTH');
    }
    return map;
  }, [trades]);

  // Build active points array
  const points: ChartPoint[] = useMemo(() => {
    if (timeframe === '1D') {
      const base = intradayPoints ?? [];
      if (base.length === 0) return [];
      const out = base.slice();
      if (livePrice > 0) {
        out[out.length - 1] = {
          ...out[out.length - 1],
          close: livePrice,
          high: Math.max(out[out.length - 1].high, livePrice),
          low: Math.min(out[out.length - 1].low, livePrice),
        };
      }
      return out;
    }

    const source = extendedDaily && extendedDaily.length > dailyCandles.length ? extendedDaily : dailyCandles;
    const sliced = sliceCandlesForTimeframe(source, timeframe);
    const out: ChartPoint[] = sliced.map(c => ({
      date: c.date,
      label: c.date,
      close: c.close,
      high: c.high,
      low: c.low,
      volume: c.volume,
      trade: tradeMap.get(c.date),
    }));

    if (out.length > 0 && livePrice > 0) {
      const last = out[out.length - 1];
      out[out.length - 1] = {
        ...last,
        close: livePrice,
        high: Math.max(last.high, livePrice),
        low: Math.min(last.low, livePrice),
      };
    }
    return out;
  }, [timeframe, intradayPoints, extendedDaily, dailyCandles, livePrice, tradeMap]);

  // Reset selection when timeframe changes
  const handleTimeframeChange = useCallback((tf: RangeTimeframe) => {
    setTimeframe(tf);
    setSelStart(null);
    setSelEnd(null);
    isDraggingRef.current = false;
  }, []);

  // Compute selection stats or full timeframe return
  const activeSelection = useMemo(() => {
    if (selStart === null || selEnd === null) return null;
    return computeSelectionStats(points, selStart, selEnd);
  }, [points, selStart, selEnd]);

  const fullPeriodStats = useMemo(() => {
    if (points.length < 2) return null;
    if (timeframe === '1D' && previousClose && previousClose > 0) {
      const end = points[points.length - 1];
      const absChange = end.close - previousClose;
      const pctChange = (absChange / previousClose) * 100;
      return {
        startDate: 'Prev Close',
        endDate: end.date,
        startPrice: previousClose,
        endPrice: end.close,
        absChange,
        pctChange,
        annualizedCagr: null,
        high: Math.max(...points.map(p => p.high)),
        low: Math.min(...points.map(p => p.low)),
        maxDrawdownPct: 0,
        tradingDays: points.length,
        calendarDays: 0,
        startIdx: 0,
        endIdx: points.length - 1,
      };
    }
    return computeSelectionStats(points, 0, points.length - 1);
  }, [points, timeframe, previousClose]);

  const displayStats = activeSelection ?? fullPeriodStats;
  const isGain = (displayStats?.absChange ?? 0) >= 0;
  const strokeColor = isGain ? 'var(--gain)' : 'var(--loss)';
  const gradId = `priceGrad-${symbol}-${isGain ? 'up' : 'dn'}`;

  // Coordinate-to-index helper matching Recharts plot margins
  const pointerToIndex = useCallback(
    (clientX: number): number | null => {
      const el = chartBoxRef.current;
      if (!el || points.length === 0) return null;
      const rect = el.getBoundingClientRect();
      const padLeft = 10;
      const padRight = 58; // matches YAxis right orientation width
      const innerWidth = Math.max(1, rect.width - padLeft - padRight);
      const x = Math.max(0, Math.min(innerWidth, clientX - rect.left - padLeft));
      const idx = Math.round((x / innerWidth) * (points.length - 1));
      return Math.max(0, Math.min(points.length - 1, idx));
    },
    [points.length]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const idx = pointerToIndex(e.clientX);
    if (idx === null) return;
    isDraggingRef.current = true;
    dragAnchorRef.current = idx;
    e.currentTarget.style.touchAction = 'none';
    setSelStart(idx);
    setSelEnd(idx);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || dragAnchorRef.current === null) return;
    const idx = pointerToIndex(e.clientX);
    if (idx === null) return;
    setSelEnd(idx);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    e.currentTarget.style.touchAction = 'pan-y';
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }
    // If user just clicked without dragging (>= 1 index apart), clear selection
    if (selStart !== null && selEnd !== null && selStart === selEnd) {
      setSelStart(null);
      setSelEnd(null);
    }
  };

  const baselinePrice =
    timeframe === '1D' && previousClose && previousClose > 0
      ? previousClose
      : points[0]?.close ?? 0;

  const yDomain = useMemo<[number, number]>(() => {
    if (points.length === 0) return [0, 100];
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      if (p.close < min) min = p.close;
      if (p.close > max) max = p.close;
    }
    if (timeframe === '1D' && previousClose && previousClose > 0) {
      min = Math.min(min, previousClose);
      max = Math.max(max, previousClose);
    }
    const pad = Math.max((max - min) * 0.08, min * 0.01);
    return [Math.max(0, min - pad), max + pad];
  }, [points, timeframe, previousClose]);

  const effectiveShowTrades = showTrades && !privacyMode && timeframe !== '1D' && trades.length > 0;
  const tradeDots = useMemo(
    () => (effectiveShowTrades ? points.filter(p => p.trade) : []),
    [effectiveShowTrades, points]
  );

  return (
    <div className="glass-card panel-body flex flex-col gap-3">
      {/* Top Bar: Return summary + Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-dim uppercase tracking-widest">
              {activeSelection ? 'Selected Range Return' : `${timeframe} Return`}
            </span>
            {activeSelection ? (
              <button
                type="button"
                onClick={() => {
                  setSelStart(null);
                  setSelEnd(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-glass-fill hover:bg-glass-hover border border-border text-[10px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
                title="Clear selection (Esc)"
              >
                <FontAwesomeIcon icon={faXmark} className="w-2.5 h-2.5" />
                Clear
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] text-dim">
                <FontAwesomeIcon icon={faArrowsLeftRight} className="w-2.5 h-2.5" />
                Drag chart to measure range
              </span>
            )}
          </div>

          {displayStats ? (
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className={`text-xl sm:text-2xl font-black tabular-nums ${isGain ? 'text-gain' : 'text-loss'}`}>
                {isGain ? '+' : ''}₹{formatNumber(displayStats.absChange, 2)} ({isGain ? '+' : ''}
                {displayStats.pctChange.toFixed(2)}%)
              </span>
              {displayStats.annualizedCagr !== null && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-glass-fill border border-border text-subtle tabular-nums">
                  CAGR {displayStats.annualizedCagr >= 0 ? '+' : ''}
                  {displayStats.annualizedCagr.toFixed(1)}%
                </span>
              )}
              <span className="text-xs text-muted-foreground tabular-nums">
                {displayStats.startDate === 'Prev Close'
                  ? 'Prev Close'
                  : formatFullDate(displayStats.startDate, timeframe)}{' '}
                (₹{formatNumber(displayStats.startPrice, 2)}) →{' '}
                {formatFullDate(displayStats.endDate, timeframe)} (₹{formatNumber(displayStats.endPrice, 2)})
              </span>
            </div>
          ) : (
            <div className="text-sm text-dim">Price history loading…</div>
          )}

          {/* Extra range telemetry when actively dragged */}
          {activeSelection && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] text-muted-foreground tabular-nums">
              <span>
                Span: <strong className="text-foreground">{activeSelection.tradingDays}</strong> bars
                {activeSelection.calendarDays > 0 ? ` (${activeSelection.calendarDays}d)` : ''}
              </span>
              <span>
                Low–High: <strong className="text-foreground">₹{formatNumber(activeSelection.low, 2)}</strong> –{' '}
                <strong className="text-foreground">₹{formatNumber(activeSelection.high, 2)}</strong>
              </span>
              <span>
                Max DD: <strong className="text-loss">{activeSelection.maxDrawdownPct.toFixed(2)}%</strong>
              </span>
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!privacyMode && trades.length > 0 && timeframe !== '1D' && (
            <button
              type="button"
              onClick={() => setShowTrades(prev => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                showTrades
                  ? 'bg-primary/15 text-primary-text border-primary/30'
                  : 'bg-glass-fill text-muted-foreground border-border hover:text-foreground'
              }`}
              title="Toggle Buy/Sell trade dots on chart"
            >
              <FontAwesomeIcon icon={faCircleDot} className="w-3 h-3" />
              Trades
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAdvancedChart}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-glass-fill hover:bg-glass-hover text-subtle hover:text-foreground border border-border transition-colors"
            title="Open TradingView candlestick chart modal"
          >
            <FontAwesomeIcon icon={faChartLine} className="w-3 h-3 text-primary-text" />
            Advanced Chart
          </button>
        </div>
      </div>

      {/* Interactive Area Chart */}
      <div
        ref={chartBoxRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-[260px] sm:h-[360px] w-full select-none cursor-crosshair touch-pan-y"
      >
        {loadingRemote && points.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-dim text-sm">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span>Loading {timeframe} chart…</span>
          </div>
        ) : points.length < 2 ? (
          <div className="h-full flex flex-col items-center justify-center gap-1 text-dim text-sm">
            <span>No {timeframe} data available for {symbol}.</span>
            {timeframe === '1D' && (
              <button
                type="button"
                onClick={() => handleTimeframeChange('1Y')}
                className="text-xs text-primary-text hover:underline mt-1"
              >
                Switch to 1Y view
              </button>
            )}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 14, right: 6, left: 10, bottom: 4 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                stroke="color-mix(in srgb, var(--highlight) 5%, transparent)"
                vertical={false}
              />

              <XAxis
                dataKey="label"
                tickFormatter={v => formatAxisDate(String(v), timeframe)}
                tick={{ fill: 'var(--dim)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                minTickGap={42}
              />

              <YAxis
                orientation="right"
                domain={yDomain}
                width={52}
                tick={{ fill: 'var(--dim)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={v => `₹${v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : Math.round(v)}`}
              />

              {baselinePrice > 0 && (
                <ReferenceLine
                  y={baselinePrice}
                  stroke="var(--dim)"
                  strokeDasharray="4 4"
                  strokeOpacity={0.45}
                />
              )}

              {/* Shaded drag-selection window */}
              {activeSelection && (
                <>
                  <ReferenceArea
                    x1={points[activeSelection.startIdx]?.label}
                    x2={points[activeSelection.endIdx]?.label}
                    fill={strokeColor}
                    fillOpacity={0.14}
                    stroke={strokeColor}
                    strokeOpacity={0.45}
                    strokeWidth={1}
                  />
                  <ReferenceDot
                    x={points[activeSelection.startIdx]?.label}
                    y={points[activeSelection.startIdx]?.close}
                    r={5}
                    fill={strokeColor}
                    stroke="var(--card-alt)"
                    strokeWidth={2}
                  />
                  <ReferenceDot
                    x={points[activeSelection.endIdx]?.label}
                    y={points[activeSelection.endIdx]?.close}
                    r={5}
                    fill={strokeColor}
                    stroke="var(--card-alt)"
                    strokeWidth={2}
                  />
                </>
              )}

              {/* Optional Buy/Sell trade dots (suppressed under privacyMode) */}
              {tradeDots.map(pt => (
                <ReferenceDot
                  key={`trade-${pt.date}`}
                  x={pt.label}
                  y={pt.close}
                  r={4}
                  fill={pt.trade === 'BUY' ? 'var(--gain)' : pt.trade === 'SELL' ? 'var(--loss)' : 'var(--warning-text)'}
                  stroke="var(--card-alt)"
                  strokeWidth={1.5}
                />
              ))}

              <Tooltip
                cursor={{ stroke: 'color-mix(in srgb, var(--highlight) 18%, transparent)', strokeWidth: 1, strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length || activeSelection) return null;
                  const pt = payload[0].payload as ChartPoint;
                  const diff = baselinePrice > 0 ? ((pt.close - baselinePrice) / baselinePrice) * 100 : 0;
                  return (
                    <div className="bg-tooltip/95 border border-border rounded-xl px-3 py-2 shadow-xl backdrop-blur-md text-xs">
                      <div className="text-[11px] text-muted-foreground mb-1">
                        {formatFullDate(pt.date, timeframe)}
                      </div>
                      <div className="text-sm font-black tabular-nums text-foreground">
                        ₹{formatNumber(pt.close, 2)}
                      </div>
                      <div className={`text-[11px] font-semibold tabular-nums ${diff >= 0 ? 'text-gain' : 'text-loss'}`}>
                        {diff >= 0 ? '+' : ''}{diff.toFixed(2)}% vs start
                      </div>
                      {pt.trade && !privacyMode && (
                        <div className="mt-1 pt-1 border-t border-border-subtle text-[10px] font-bold uppercase tracking-wider text-primary-text">
                          {pt.trade === 'BOTH' ? 'Buy & Sell executed' : `${pt.trade} executed`}
                        </div>
                      )}
                    </div>
                  );
                }}
              />

              <Area
                type="monotone"
                dataKey="close"
                stroke={strokeColor}
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
                activeDot={{ r: 4, fill: strokeColor, stroke: 'var(--card-alt)', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Timeframe selector bar */}
      <div className="flex items-center gap-1 overflow-x-auto pt-1 border-t border-border-subtle">
        {TIMEFRAMES.map(tf => {
          const active = tf === timeframe;
          return (
            <button
              key={tf}
              type="button"
              onClick={() => handleTimeframeChange(tf)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                active
                  ? isGain
                    ? 'bg-success/15 text-gain border border-success/30'
                    : 'bg-destructive/15 text-loss border border-destructive/30'
                  : 'text-muted-foreground hover:text-foreground hover:bg-glass-fill border border-transparent'
              }`}
            >
              {tf}
            </button>
          );
        })}
      </div>
    </div>
  );
}
