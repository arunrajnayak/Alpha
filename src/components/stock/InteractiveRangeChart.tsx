'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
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
import { faXmark, faCircleDot, faChartLine } from '@fortawesome/free-solid-svg-icons';
import { getStockCandles } from '@/app/actions/chart';
import { todayISTYmd } from '@/lib/tz';
import { formatNumber } from '@/lib/format';
import { computeSelectionStats, type DailyCandle } from '@/lib/stock-details/metrics';
import {
  getBenchmarkCandlesAction,
  type BenchmarkId,
  type StockTradeRow,
} from '@/app/actions/stock-details';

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
  tradeDetails?: Array<{ type: 'BUY' | 'SELL'; quantity: number; price: number }>;
  stockPct?: number;
  nifty50Pct?: number | null;
  dma50?: number | null;
  dma200?: number | null;
}

interface InteractiveRangeChartProps {
  symbol: string;
  dailyCandles: DailyCandle[];
  livePrice: number;
  previousClose: number | null;
  trades: StockTradeRow[];
  privacyMode: boolean;
  onOpenAdvancedChart?: () => void;
}

function formatAxisDate(dateStr: string, tf: RangeTimeframe): string {
  if (tf === '1D') {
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
  if (tf === '1D') return dateStr.slice(11, 16) || dateStr;
  try {
    return format(parseISO(dateStr.slice(0, 10)), 'd MMM yyyy');
  } catch {
    return dateStr;
  }
}

function formatPillDate(dateStr: string, tf: RangeTimeframe): string {
  if (tf === '1D') return dateStr.slice(11, 16) || dateStr;
  try {
    return format(parseISO(dateStr.slice(0, 10)), 'd MMM yy');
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
  const [intradaySessionDate, setIntradaySessionDate] = useState<string | null>(null);
  const [extendedDaily, setExtendedDaily] = useState<DailyCandle[] | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);

  // Benchmark comparison & DMA overlay toggles (main chart)
  const [compareNifty50, setCompareNifty50] = useState(false);
  const [showDma50, setShowDma50] = useState(false);
  const [showDma200, setShowDma200] = useState(false);
  const [benchmarkData, setBenchmarkData] = useState<Partial<Record<BenchmarkId, Array<{ date: string; close: number }>>>>({});
  const [loadingBench, setLoadingBench] = useState(false);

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

  // Prefetch extended daily history once on mount so we know the stock's true listing span
  // and can accurately hide irrelevant timeframes (e.g. 5Y on a 3Y-old stock).
  useEffect(() => {
    if (extendedDaily !== null || dailyCandles.length >= 1300) return;
    let cancelled = false;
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
        setExtendedDaily(mapped.length > dailyCandles.length ? mapped : dailyCandles);
      })
      .catch(() => {
        if (!cancelled) setExtendedDaily(dailyCandles);
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, extendedDaily, dailyCandles]);

  // Compute true calendar span of available daily history
  const effectiveDaily =
    extendedDaily && extendedDaily.length > dailyCandles.length ? extendedDaily : dailyCandles;
  const historySpanDays = useMemo(() => {
    if (effectiveDaily.length < 2) return 0;
    const startMs = Date.parse(effectiveDaily[0].date + 'T00:00:00Z');
    const endMs = Date.parse(effectiveDaily[effectiveDaily.length - 1].date + 'T00:00:00Z');
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return 0;
    return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
  }, [effectiveDaily]);

  const visibleTimeframes = useMemo(() => {
    return TIMEFRAMES.filter(tf => {
      if (tf === '1D' || tf === 'YTD' || tf === 'ALL') return true;
      if (tf === '1W') return historySpanDays >= 5;
      if (tf === '1M') return historySpanDays >= 25;
      if (tf === '3M') return historySpanDays >= 80;
      if (tf === '6M') return historySpanDays >= 160;
      if (tf === '1Y') return historySpanDays >= 340;
      if (tf === '3Y') return historySpanDays >= 3 * 365 - 30;
      if (tf === '5Y') return historySpanDays >= 5 * 365 - 30;
      return true;
    });
  }, [historySpanDays]);

  // Fallback gracefully if default 1Y is not available for a newly listed stock
  useEffect(() => {
    if (extendedDaily !== null && !visibleTimeframes.includes(timeframe)) {
      setTimeframe('ALL');
    }
  }, [extendedDaily, visibleTimeframes, timeframe]);

  // Load 1D intraday candles on demand
  useEffect(() => {
    let cancelled = false;

    if (timeframe === '1D' && intradayPoints === null) {
      setLoadingRemote(true);
      const today = todayISTYmd();
      const fromObj = new Date(today + 'T00:00:00Z');
      // 14-day lookback guarantees we capture the previous trading session
      // across weekends and multi-day market holidays.
      fromObj.setUTCDate(fromObj.getUTCDate() - 14);
      const fromDate = fromObj.toISOString().slice(0, 10);

      getStockCandles(symbol, '5minute', fromDate, today)
        .then(raw => {
          if (cancelled) return;
          if (!raw.length) {
            setIntradayPoints([]);
            setIntradaySessionDate(null);
            return;
          }

          const normalizeIso = (t: number | string): string => {
            if (typeof t === 'number' && Number.isFinite(t)) {
              return new Date(t * 1000).toISOString();
            }
            const parsed = Date.parse(String(t));
            return Number.isFinite(parsed) ? new Date(parsed).toISOString() : '';
          };

          const sorted = raw
            .map(c => ({ c, iso: normalizeIso(c.time) }))
            .filter(item => item.iso.length >= 16)
            .sort((a, b) => a.iso.localeCompare(b.iso));

          if (!sorted.length) {
            setIntradayPoints([]);
            setIntradaySessionDate(null);
            return;
          }

          // Pick the latest trading session present in the data (handles closed market)
          const latestDay = sorted[sorted.length - 1].iso.slice(0, 10);
          const pts: ChartPoint[] = sorted
            .filter(item => item.iso.slice(0, 10) === latestDay)
            .map(({ c, iso }) => {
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

          setIntradaySessionDate(latestDay);
          setIntradayPoints(pts);
        })
        .catch(() => {
          if (!cancelled) {
            setIntradayPoints([]);
            setIntradaySessionDate(null);
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingRemote(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [timeframe, symbol, intradayPoints]);

  // Trade markers map (date -> aggregated kind + individual fills for tooltip)
  const tradeMap = useMemo(() => {
    const map = new Map<
      string,
      { kind: 'BUY' | 'SELL' | 'BOTH'; items: Array<{ type: 'BUY' | 'SELL'; quantity: number; price: number }> }
    >();
    for (const t of trades) {
      if (t.type !== 'BUY' && t.type !== 'SELL') continue;
      const existing = map.get(t.date);
      const fill = { type: t.type as 'BUY' | 'SELL', quantity: t.quantity, price: t.price };
      if (!existing) {
        map.set(t.date, { kind: fill.type, items: [fill] });
      } else {
        const kind = existing.kind === fill.type ? existing.kind : 'BOTH';
        existing.kind = kind;
        existing.items.push(fill);
      }
    }
    return map;
  }, [trades]);

  // Lazily fetch benchmark index history when toggled ON
  useEffect(() => {
    const needed: BenchmarkId[] = [];
    if (compareNifty50 && !benchmarkData.NIFTY50) needed.push('NIFTY50');
    if (needed.length === 0) return;

    let cancelled = false;
    setLoadingBench(true);
    const today = todayISTYmd();
    const fromObj = new Date(today + 'T00:00:00Z');
    fromObj.setUTCFullYear(fromObj.getUTCFullYear() - 9);
    const fromDate = fromObj.toISOString().slice(0, 10);

    Promise.all(
      needed.map(id =>
        getBenchmarkCandlesAction(id, fromDate, today).then(rows => [id, rows] as const)
      )
    )
      .then(entries => {
        if (cancelled) return;
        setBenchmarkData(prev => {
          const next = { ...prev };
          for (const [id, rows] of entries) {
            if (rows.length > 0) next[id] = rows;
          }
          return next;
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingBench(false);
      });

    return () => {
      cancelled = true;
    };
  }, [compareNifty50, benchmarkData]);

  // Only switch Y-axis to % return mode once benchmark data is actually loaded
  const hasNifty50Series = Boolean(benchmarkData.NIFTY50 && benchmarkData.NIFTY50.length > 0);
  const isComparing = timeframe !== '1D' && compareNifty50 && hasNifty50Series;
  const activeDma50 = timeframe !== '1D' && !isComparing && showDma50;
  const activeDma200 = timeframe !== '1D' && !isComparing && showDma200;

  const dmaMaps = useMemo(() => {
    const source = extendedDaily && extendedDaily.length > dailyCandles.length ? extendedDaily : dailyCandles;
    const dma50 = new Map<string, number>();
    const dma200 = new Map<string, number>();
    if (source.length === 0) return { dma50, dma200, len: 0 };

    let sum50 = 0;
    let sum200 = 0;
    for (let i = 0; i < source.length; i++) {
      const c = i === source.length - 1 && livePrice > 0 ? livePrice : source[i].close;
      sum50 += c;
      sum200 += c;
      if (i >= 50) {
        sum50 -= source[i - 50].close;
      }
      if (i >= 200) {
        sum200 -= source[i - 200].close;
      }
      if (i >= 49) dma50.set(source[i].date, sum50 / 50);
      if (i >= 199) dma200.set(source[i].date, sum200 / 200);
    }
    return { dma50, dma200, len: source.length };
  }, [extendedDaily, dailyCandles, livePrice]);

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
    const out: ChartPoint[] = sliced.map(c => {
      const tm = tradeMap.get(c.date);
      return {
        date: c.date,
        label: c.date,
        close: c.close,
        high: c.high,
        low: c.low,
        volume: c.volume,
        trade: tm?.kind,
        tradeDetails: tm?.items,
        dma50: dmaMaps.dma50.get(c.date) ?? null,
        dma200: dmaMaps.dma200.get(c.date) ?? null,
      };
    });

    if (out.length > 0 && livePrice > 0) {
      const last = out[out.length - 1];
      out[out.length - 1] = {
        ...last,
        close: livePrice,
        high: Math.max(last.high, livePrice),
        low: Math.min(last.low, livePrice),
      };
    }

    // Attach normalized % return series when comparing against Nifty 50
    if (isComparing && out.length >= 2) {
      const baseStock = out[0].close;
      const n50Map = compareNifty50 && benchmarkData.NIFTY50
        ? new Map(benchmarkData.NIFTY50.map(r => [r.date, r.close]))
        : null;

      let baseN50: number | null = null;
      let lastN50: number | null = null;

      return out.map(p => {
        const stockPct = baseStock > 0 ? ((p.close - baseStock) / baseStock) * 100 : 0;
        let nifty50Pct: number | null = null;
        if (n50Map) {
          const val = n50Map.get(p.date) ?? lastN50;
          if (val && val > 0) {
            if (baseN50 === null) baseN50 = val;
            lastN50 = val;
            nifty50Pct = ((val - baseN50) / baseN50) * 100;
          }
        }
        return { ...p, stockPct, nifty50Pct };
      });
    }

    return out;
  }, [timeframe, intradayPoints, extendedDaily, dailyCandles, livePrice, tradeMap, dmaMaps, isComparing, compareNifty50, benchmarkData]);

  const handleTimeframeChange = useCallback((tf: RangeTimeframe) => {
    setTimeframe(tf);
    setSelStart(null);
    setSelEnd(null);
    isDraggingRef.current = false;
  }, []);

  // Active drag selection stats (rendered as overlaid pill — zero layout shift!)
  const activeSelection = useMemo(() => {
    if (selStart === null || selEnd === null) return null;
    return computeSelectionStats(points, selStart, selEnd);
  }, [points, selStart, selEnd]);

  // Static full-timeframe stats (header stays completely stable during drag)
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
      };
    }
    return computeSelectionStats(points, 0, points.length - 1);
  }, [points, timeframe, previousClose]);

  const periodGain = (fullPeriodStats?.absChange ?? 0) >= 0;
  const strokeColor = periodGain ? 'var(--gain)' : 'var(--loss)';
  const selGain = (activeSelection?.absChange ?? 0) >= 0;
  const selColor = selGain ? 'var(--gain)' : 'var(--loss)';
  const gradId = `priceGrad-${symbol}-${periodGain ? 'up' : 'dn'}`;

  // Coordinate-to-index helper matching Recharts plot margins
  const pointerToIndex = useCallback(
    (clientX: number): number | null => {
      const el = chartBoxRef.current;
      if (!el || points.length === 0) return null;
      const rect = el.getBoundingClientRect();
      const padLeft = 10;
      const padRight = 70;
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
    if (selStart !== null && selEnd !== null && selStart === selEnd) {
      setSelStart(null);
      setSelEnd(null);
    }
  };

  // Horizontal center % for the floating Google-Finance-style range pill
  const selCenterPct = useMemo(() => {
    if (!activeSelection || points.length <= 1) return 50;
    const mid = (activeSelection.startIdx + activeSelection.endIdx) / 2;
    const raw = (mid / (points.length - 1)) * 100;
    return Math.max(18, Math.min(78, raw));
  }, [activeSelection, points.length]);

  const baselinePrice =
    timeframe === '1D' && previousClose && previousClose > 0
      ? previousClose
      : points[0]?.close ?? 0;

  const lastPoint = points.at(-1);
  const nifty50Ret = compareNifty50 && lastPoint?.nifty50Pct !== undefined ? lastPoint.nifty50Pct : null;

  const yDomain = useMemo<[number, number]>(() => {
    if (points.length === 0) return [0, 100];
    if (isComparing) {
      let min = 0;
      let max = 0;
      for (const p of points) {
        for (const v of [p.stockPct, p.nifty50Pct]) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            if (v < min) min = v;
            if (v > max) max = v;
          }
        }
      }
      const pad = Math.max((max - min) * 0.08, 2);
      return [min - pad, max + pad];
    }
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      if (p.close < min) min = p.close;
      if (p.close > max) max = p.close;
      if (activeDma50 && typeof p.dma50 === 'number' && Number.isFinite(p.dma50)) {
        if (p.dma50 < min) min = p.dma50;
        if (p.dma50 > max) max = p.dma50;
      }
      if (activeDma200 && typeof p.dma200 === 'number' && Number.isFinite(p.dma200)) {
        if (p.dma200 < min) min = p.dma200;
        if (p.dma200 > max) max = p.dma200;
      }
    }
    if (timeframe === '1D' && previousClose && previousClose > 0) {
      min = Math.min(min, previousClose);
      max = Math.max(max, previousClose);
    }
    const pad = Math.max((max - min) * 0.08, min * 0.01);
    return [Math.max(0, min - pad), max + pad];
  }, [points, timeframe, previousClose, isComparing, activeDma50, activeDma200]);

  const formatYAxisTick = useCallback(
    (v: number) => {
      if (!Number.isFinite(v)) return '';
      if (isComparing) {
        return `${v >= 0 ? '+' : ''}${Math.round(v)}%`;
      }
      const span = yDomain[1] - yDomain[0];
      const decimals = span < 5 ? 2 : span < 25 ? 1 : 0;
      return `₹${v.toLocaleString('en-IN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`;
    },
    [yDomain, isComparing]
  );

  const effectiveShowTrades = showTrades && !privacyMode && timeframe !== '1D' && !isComparing && trades.length > 0;
  const tradeDots = useMemo(
    () => (effectiveShowTrades ? points.filter(p => p.trade) : []),
    [effectiveShowTrades, points]
  );

  return (
    <div className="glass-card panel-body flex flex-col gap-3">
      {/* Minimal single-row header (fixed height — never shifts on drag) */}
      <div className="flex items-center justify-between gap-2 min-h-[28px]">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap tabular-nums">
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-none">
            ₹{formatNumber(livePrice, 2)}
          </span>
          {fullPeriodStats ? (
            <>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  periodGain
                    ? 'bg-success/10 text-gain border-success/25'
                    : 'bg-destructive/10 text-loss border-destructive/25'
                }`}
              >
                <span className="text-[10px] leading-none">{periodGain ? '▲' : '▼'}</span>
                {periodGain ? '+' : ''}{fullPeriodStats.pctChange.toFixed(2)}%
              </span>

              {fullPeriodStats.annualizedCagr !== null && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-highlight/[0.04] border border-border-subtle text-xs">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-dim">
                    CAGR
                  </span>
                  <span
                    className={`font-semibold ${
                      fullPeriodStats.annualizedCagr >= 0 ? 'text-gain' : 'text-loss'
                    }`}
                  >
                    {fullPeriodStats.annualizedCagr >= 0 ? '+' : ''}
                    {fullPeriodStats.annualizedCagr.toFixed(1)}%
                  </span>
                </span>
              )}

              {timeframe === '1D' && intradaySessionDate && intradaySessionDate !== todayISTYmd() && (
                <span className="px-2 py-1 rounded-lg bg-highlight/[0.04] border border-border-subtle text-[11px] font-medium text-muted-foreground">
                  {formatFullDate(intradaySessionDate, '1Y')}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs text-dim">Loading…</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!privacyMode && trades.length > 0 && timeframe !== '1D' && (
            <button
              type="button"
              onClick={() => setShowTrades(prev => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors shrink-0 ${
                showTrades
                  ? 'bg-primary/15 text-primary-text border-primary/30'
                  : 'bg-glass-fill text-muted-foreground border-border hover:text-foreground'
              }`}
              title="Toggle Buy/Sell trade dots"
            >
              <FontAwesomeIcon icon={faCircleDot} className="w-2.5 h-2.5" />
              Trades
            </button>
          )}
          {onOpenAdvancedChart && (
            <button
              type="button"
              onClick={onOpenAdvancedChart}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary/12 hover:bg-primary/20 border border-primary/30 text-[11px] font-semibold text-primary-text hover:text-primary-200 transition-colors cursor-pointer"
              title="Open TradingView candlestick chart"
            >
              <FontAwesomeIcon icon={faChartLine} className="w-3 h-3" />
              <span>Advanced Chart</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Area Chart */}
      <div
        ref={chartBoxRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-[260px] sm:h-[340px] w-full select-none cursor-crosshair touch-pan-y"
      >
        {/* Overlaid Google-Finance-style drag return pill (ZERO layout shift) */}
        {activeSelection && (
          <div
            className="absolute bottom-7 z-20 -translate-x-1/2 pointer-events-auto"
            style={{ left: `${selCenterPct}%` }}
          >
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-tooltip/95 border border-border shadow-lg backdrop-blur-md text-[11px] whitespace-nowrap tabular-nums">
              <span className={`font-bold ${selGain ? 'text-gain' : 'text-loss'}`}>
                {selGain ? '+' : ''}₹{formatNumber(activeSelection.absChange, 2)} ({selGain ? '+' : ''}
                {activeSelection.pctChange.toFixed(2)}%) {selGain ? '↑' : '↓'}
              </span>
              <span className="text-muted-foreground">
                {formatPillDate(activeSelection.startDate, timeframe)}–{formatPillDate(activeSelection.endDate, timeframe)}
              </span>
              {activeSelection.annualizedCagr !== null && (
                <span className="text-dim hidden sm:inline">
                  CAGR {activeSelection.annualizedCagr >= 0 ? '+' : ''}{activeSelection.annualizedCagr.toFixed(1)}%
                </span>
              )}
              <button
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation();
                  setSelStart(null);
                  setSelEnd(null);
                }}
                className="text-dim hover:text-foreground p-0.5 leading-none"
                aria-label="Clear selection"
                title="Clear selection (Esc)"
              >
                <FontAwesomeIcon icon={faXmark} className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
        )}

        {loadingRemote && points.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-dim text-xs">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span>Loading {timeframe}…</span>
          </div>
        ) : points.length < 2 ? (
          <div className="h-full flex flex-col items-center justify-center gap-1 text-dim text-xs">
            <span>No {timeframe} data available for {symbol}.</span>
            {timeframe === '1D' && (
              <button
                type="button"
                onClick={() => handleTimeframeChange('1Y')}
                className="text-primary-text hover:underline mt-1"
              >
                Switch to 1Y
              </button>
            )}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 12, right: 6, left: 10, bottom: 4 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={isComparing ? 0.16 : 0.26} />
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
                tickMargin={8}
                padding={{ right: 16 }}
              />

              <YAxis
                orientation="right"
                domain={yDomain}
                tickCount={5}
                width={64}
                tick={{ fill: 'var(--dim)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                padding={{ top: 8, bottom: 14 }}
                tickFormatter={formatYAxisTick}
              />

              {isComparing ? (
                <ReferenceLine y={0} stroke="var(--dim)" strokeDasharray="4 4" strokeOpacity={0.45} />
              ) : (
                baselinePrice > 0 && (
                  <ReferenceLine
                    y={baselinePrice}
                    stroke="var(--dim)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.45}
                  />
                )
              )}

              {/* Shaded drag-selection window */}
              {activeSelection && (
                <>
                  <ReferenceArea
                    x1={points[activeSelection.startIdx]?.label}
                    x2={points[activeSelection.endIdx]?.label}
                    fill={selColor}
                    fillOpacity={0.18}
                    stroke={selColor}
                    strokeOpacity={0.5}
                    strokeWidth={1}
                  />
                  {!isComparing && (
                    <>
                      <ReferenceDot
                        x={points[activeSelection.startIdx]?.label}
                        y={points[activeSelection.startIdx]?.close}
                        r={4}
                        fill={selColor}
                        stroke="var(--card-alt)"
                        strokeWidth={1.5}
                      />
                      <ReferenceDot
                        x={points[activeSelection.endIdx]?.label}
                        y={points[activeSelection.endIdx]?.close}
                        r={4}
                        fill={selColor}
                        stroke="var(--card-alt)"
                        strokeWidth={1.5}
                      />
                    </>
                  )}
                </>
              )}

              <Tooltip
                cursor={{ stroke: 'color-mix(in srgb, var(--highlight) 18%, transparent)', strokeWidth: 1, strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length || activeSelection) return null;
                  const pt = payload[0].payload as ChartPoint;
                  if (isComparing) {
                    return (
                      <div className="bg-tooltip/95 border border-border rounded-xl px-2.5 py-2 shadow-xl backdrop-blur-md text-xs space-y-1 min-w-[155px] tabular-nums">
                        <div className="text-[10px] text-muted-foreground">{formatFullDate(pt.date, timeframe)}</div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold text-foreground">{symbol}</span>
                          <span className={`font-bold ${(pt.stockPct ?? 0) >= 0 ? 'text-gain' : 'text-loss'}`}>
                            {(pt.stockPct ?? 0) >= 0 ? '+' : ''}{(pt.stockPct ?? 0).toFixed(2)}%
                          </span>
                        </div>
                        {compareNifty50 && pt.nifty50Pct !== null && pt.nifty50Pct !== undefined && (
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-primary-text">Nifty 50</span>
                            <span className="font-semibold text-subtle">
                              {pt.nifty50Pct >= 0 ? '+' : ''}{pt.nifty50Pct.toFixed(2)}%
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  }
                  const diff = baselinePrice > 0 ? ((pt.close - baselinePrice) / baselinePrice) * 100 : 0;
                  return (
                    <div className="bg-tooltip/95 border border-border rounded-xl px-2.5 py-2 shadow-xl backdrop-blur-md text-xs">
                      <div className="text-[10px] text-muted-foreground mb-0.5">
                        {formatFullDate(pt.date, timeframe)}
                      </div>
                      <div className="text-sm font-bold tabular-nums text-foreground">
                        ₹{formatNumber(pt.close, 2)}
                      </div>
                      <div className={`text-[10px] font-semibold tabular-nums ${diff >= 0 ? 'text-gain' : 'text-loss'}`}>
                        {diff >= 0 ? '+' : ''}{diff.toFixed(2)}%
                      </div>
                      {((activeDma50 && pt.dma50) || (activeDma200 && pt.dma200)) && (
                        <div className="mt-1.5 pt-1.5 border-t border-border-subtle space-y-0.5 text-[10px] tabular-nums">
                          {activeDma50 && pt.dma50 && (
                            <div className="flex items-center justify-between gap-3">
                              <span style={{ color: '#4caf50' }}>50 DMA</span>
                              <span className="font-semibold text-subtle">₹{formatNumber(pt.dma50, 2)}</span>
                            </div>
                          )}
                          {activeDma200 && pt.dma200 && (
                            <div className="flex items-center justify-between gap-3">
                              <span style={{ color: '#ff9800' }}>200 DMA</span>
                              <span className="font-semibold text-subtle">₹{formatNumber(pt.dma200, 2)}</span>
                            </div>
                          )}
                        </div>
                      )}
                      {pt.tradeDetails && pt.tradeDetails.length > 0 && !privacyMode && (
                        <div className="mt-1.5 pt-1.5 border-t border-border-subtle space-y-1 tabular-nums">
                          {pt.tradeDetails.map((fill, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-3 text-[10px]">
                              <span
                                className={`font-bold uppercase ${
                                  fill.type === 'BUY' ? 'text-gain' : 'text-loss'
                                }`}
                              >
                                {fill.type}
                              </span>
                              <span className="text-subtle">
                                {formatNumber(fill.quantity, 0)} @ ₹{formatNumber(fill.price, 2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }}
              />

              <Area
                type="monotone"
                dataKey={isComparing ? 'stockPct' : 'close'}
                stroke={strokeColor}
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
                activeDot={{ r: 4, fill: strokeColor, stroke: 'var(--card-alt)', strokeWidth: 2 }}
              />

              {isComparing && compareNifty50 && (
                <Line
                  type="monotone"
                  dataKey="nifty50Pct"
                  stroke="var(--primary-text)"
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              )}

              {activeDma50 && (
                <Line
                  type="monotone"
                  dataKey="dma50"
                  stroke="#4caf50"
                  strokeWidth={1.4}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              )}

              {activeDma200 && (
                <Line
                  type="monotone"
                  dataKey="dma200"
                  stroke="#ff9800"
                  strokeWidth={1.6}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              )}

              {/* Buy/Sell trade dots rendered ON TOP of the price line (suppressed under privacyMode) */}
              {tradeDots.map(pt => {
                const dotColor =
                  pt.trade === 'BUY' ? 'var(--gain)' : pt.trade === 'SELL' ? 'var(--loss)' : 'var(--warning-text)';
                return (
                  <ReferenceDot
                    key={`trade-${pt.date}`}
                    x={pt.label}
                    y={pt.close}
                    r={4.5}
                    fill={dotColor}
                    stroke="var(--card-alt)"
                    strokeWidth={1.5}
                    ifOverflow="visible"
                    shape={(props) => {
                      const cx = Number(props.cx ?? 0);
                      const cy = Number(props.cy ?? 0);
                      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return <g />;
                      return (
                        <g>
                          <circle cx={cx} cy={cy} r={8} fill={dotColor} fillOpacity={0.2} />
                          <circle cx={cx} cy={cy} r={4.2} fill={dotColor} stroke="var(--card-alt)" strokeWidth={1.5} />
                        </g>
                      );
                    }}
                  />
                );
              })}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Timeframe selector + benchmark comparison toggles */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1 border-t border-border-subtle">
        <div className="flex items-center gap-1 overflow-x-auto">
          {visibleTimeframes.map(tf => {
            const active = tf === timeframe;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => handleTimeframeChange(tf)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  active
                    ? periodGain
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

        {timeframe !== '1D' && (
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {dmaMaps.len >= 50 && (
              <button
                type="button"
                onClick={() => {
                  setCompareNifty50(false);
                  setShowDma50(v => !v);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap tabular-nums ${
                  activeDma50
                    ? 'bg-[#4caf50]/15 text-[#66bb6a] border-[#4caf50]/35'
                    : 'bg-highlight/[0.03] text-muted-foreground border-border-subtle hover:text-foreground hover:bg-highlight/[0.07]'
                }`}
                title="Toggle 50-day moving average"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#4caf50]" />
                <span>50 DMA</span>
              </button>
            )}
            {dmaMaps.len >= 200 && (
              <button
                type="button"
                onClick={() => {
                  setCompareNifty50(false);
                  setShowDma200(v => !v);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap tabular-nums ${
                  activeDma200
                    ? 'bg-[#ff9800]/15 text-[#ffb74d] border-[#ff9800]/35'
                    : 'bg-highlight/[0.03] text-muted-foreground border-border-subtle hover:text-foreground hover:bg-highlight/[0.07]'
                }`}
                title="Toggle 200-day moving average"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff9800]" />
                <span>200 DMA</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCompareNifty50(v => {
                  const next = !v;
                  if (next) {
                    setShowDma50(false);
                    setShowDma200(false);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap tabular-nums ${
                compareNifty50
                  ? 'bg-primary/15 text-primary-text border-primary/30'
                  : 'bg-highlight/[0.03] text-muted-foreground border-border-subtle hover:text-foreground hover:bg-highlight/[0.07]'
              }`}
              title="Compare against Nifty 50"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-primary-text" />
              <span>Nifty 50</span>
              {compareNifty50 && nifty50Ret !== null && (
                <span className="opacity-85">
                  {nifty50Ret >= 0 ? '+' : ''}{nifty50Ret.toFixed(1)}%
                </span>
              )}
            </button>
            {loadingBench && (
              <span className="w-3 h-3 border-2 border-primary/60 border-t-transparent rounded-full animate-spin" />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
