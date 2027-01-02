'use client';

import { ChartPanel } from '@/components/ui/PageSkeleton';
import { revealDetail } from '@/components/ui/revealDetail';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import dynamic from 'next/dynamic';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, X } from 'lucide-react';
import { Button } from '@heroui/react';
import {
  CandleData,
  CandleBarStats,
  TradeMarker,
  ChartInterval,
  ChartPeriod,
  DEFAULT_RIGHT_OFFSET,
  MIN_BAR_SPACING,
  MAX_BAR_SPACING,
  getDefaultPeriodForInterval,
  isPeriodValidForInterval,
  getMondayOfWeek,
  getFirstOfMonth,
  loadChartPreferences,
  saveChartPreferences,
  sanitizeCandles,
  aggregateDailyToWeekly,
  aggregateDailyToMonthly,
} from '@/lib/chart-types';
import { getChartBundle, getStockCandles, getStockInfo } from '@/app/actions/chart';
import ChartControls from './ChartControls';
import { VisibleIndicators, LiveTick } from './TradingViewChart';
import { useLiveData } from '@/context/LiveDataContext';
import type { PriceUpdate } from '@/hooks/useUpstoxStream';
import { isMarketOpen } from '@/lib/market-status-utils';
import { todayISTYmd } from '@/lib/tz';

const loadTradingViewChart = () => import('./TradingViewChart');
const TradingViewChart = dynamic(loadTradingViewChart, {
  loading: () => (
    <div className="h-full min-h-[380px] bg-card-alt/60 rounded-xl animate-pulse flex items-center justify-center text-dim text-sm">
      <span role="status" className="max-md:sr-only">Loading chart engine...</span>
      <ChartPanel framed={false} className="h-full min-h-[380px] w-full p-3 md:hidden" />
    </div>
  ),
  ssr: false,
});

const INITIAL_DAILY_LOOKBACK_YEARS = 3;
const CANDLE_CACHE_TTL_MS = {
  '5minute': 30_000,
  day: 5 * 60_000,
  week: 5 * 60_000,
  month: 5 * 60_000,
} as const;

interface ChartMetaCache {
  trades: TradeMarker[];
  stockInfo: Awaited<ReturnType<typeof getStockInfo>>;
}

interface CandleCacheEntry {
  candles: CandleData[];
  hasMoreOlder: boolean;
  fetchedAt: number;
}

/**
 * Isolated wrapper for ChartControls so crosshair hover updates ONLY re-render
 * this lightweight toolbar instead of the entire StockChartModalContent tree.
 */
const ChartControlsWithHover = React.memo(function ChartControlsWithHover({
  interval,
  period,
  onIntervalChange,
  onPeriodChange,
  loading,
  isLogScale,
  onToggleLogScale,
  defaultCandleStats,
  registerHoverSubscriber,
}: {
  interval: ChartInterval;
  period: ChartPeriod | null;
  onIntervalChange: (i: ChartInterval) => void;
  onPeriodChange: (p: ChartPeriod | null) => void;
  loading?: boolean;
  isLogScale?: boolean;
  onToggleLogScale?: () => void;
  defaultCandleStats: CandleBarStats | null;
  registerHoverSubscriber: (fn: (stats: CandleBarStats | null) => void) => () => void;
}) {
  const [hovered, setHovered] = useState<CandleBarStats | null>(null);

  useEffect(() => {
    return registerHoverSubscriber(setHovered);
  }, [registerHoverSubscriber]);

  return (
    <ChartControls
      interval={interval}
      period={period}
      onIntervalChange={onIntervalChange}
      onPeriodChange={onPeriodChange}
      loading={loading}
      isLogScale={isLogScale}
      onToggleLogScale={onToggleLogScale}
      candleStats={hovered ?? defaultCandleStats}
    />
  );
});

export interface HoldingSummary {
  symbol: string;
  currentValue?: number;
  dayChangePercent?: number;
  dayChange?: number;
  currentPrice?: number;
  marketCapCategory?: string;
  sector?: string;
  formattedValue?: string;
  totalPnlPercent?: number;
}

interface StockChartModalProps {
  source?: DOMRect;
  symbol: string | null;
  isOpen: boolean;
  onClose: () => void;
  holding?: HoldingSummary | null;
  privacyMode?: boolean;
}

function StockChartModalContent({
  source,
  symbol,
  onClose,
  holding,
}: {
  source?: DOMRect;
  symbol: string;
  onClose: () => void;
  holding?: HoldingSummary | null;
  privacyMode?: boolean;
}) {
  const queryClient = useQueryClient();
  const panelRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (panelRef.current) revealDetail(panelRef.current, source);
  }, [source]);
  const [initialPrefs] = useState(() => loadChartPreferences());
  const prefsRef = useRef(initialPrefs);
  const [interval, setInterval] = useState<ChartInterval>(initialPrefs.interval);
  const intervalRef = useRef(interval);
  useEffect(() => { intervalRef.current = interval; }, [interval]);
  const [chartZoomPrefs, setChartZoomPrefs] = useState(() => ({
    barSpacingByInterval: initialPrefs.barSpacingByInterval,
    rightOffsetByInterval: initialPrefs.rightOffsetByInterval,
  }));
  const [period, setPeriod] = useState<ChartPeriod | null>(() => {
    const saved = initialPrefs.periodByInterval?.[initialPrefs.interval];
    if (saved !== undefined && isPeriodValidForInterval(initialPrefs.interval, saved)) return saved;
    if (initialPrefs.barSpacingByInterval?.[initialPrefs.interval]) return null;
    return isPeriodValidForInterval(initialPrefs.interval, initialPrefs.period ?? null)
      ? initialPrefs.period!
      : getDefaultPeriodForInterval(initialPrefs.interval);
  });
  const [visibleIndicators] = useState<VisibleIndicators>(initialPrefs.visibleIndicators);
  const [isLogScale, setIsLogScale] = useState<boolean>(() => initialPrefs.isLogScale ?? false);
  const [resetZoomTrigger, setResetZoomTrigger] = useState(0);

  const handleToggleLogScale = useCallback(() => {
    setIsLogScale(prev => {
      const next = !prev;
      prefsRef.current = { ...prefsRef.current, isLogScale: next };
      saveChartPreferences({ isLogScale: next });
      return next;
    });
  }, []);

  const { subscribeToPrices, subscribeToInstruments, initialize } = useLiveData();
  const [candles, setCandles] = useState<CandleData[]>(() => {
    const cached = queryClient.getQueryData<CandleCacheEntry>(['chart-candles', symbol.toUpperCase(), initialPrefs.interval]);
    return cached?.candles ?? [];
  });
  // Mirror candles in a ref so live-tick & pagination handlers read latest without stale closures
  const candlesRef = useRef<CandleData[]>(candles);
  useEffect(() => { candlesRef.current = candles; }, [candles]);
  const [liveTick, setLiveTick] = useState<LiveTick | null>(null);
  const [trades, setTrades] = useState<TradeMarker[]>(() => {
    const cached = queryClient.getQueryData<ChartMetaCache>(['chart-meta', symbol.toUpperCase()]);
    return cached?.trades ?? [];
  });
  const [stockInfo, setStockInfo] = useState<{
    symbol: string;
    instrumentKey?: string;
    currentPrice?: number;
    change?: number;
    changePercent?: number;
    inPortfolio: boolean;
    quantity?: number;
    invested?: number;
    pnl?: number;
    pnlPercent?: number;
    todayOHLC?: { open: number; high: number; low: number; close: number; volume: number };
  } | null>(() => {
    const cached = queryClient.getQueryData<ChartMetaCache>(['chart-meta', symbol.toUpperCase()]);
    return cached?.stockInfo ?? null;
  });
  // Tracks the running live daily candle OHLC across ticks (so high/low accumulate correctly)
  const liveBarRef = useRef<LiveTick | null>(null);
  const [livePrice, setLivePrice] = useState<{
    price: number;
    change?: number;
    changePercent?: number;
  } | null>(null);
  const [loading, setLoading] = useState(() => candles.length === 0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const hasMoreOlderRef = useRef(true);
  const [error, setError] = useState<string | null>(null);
  const hoverSubscriberRef = useRef<((stats: CandleBarStats | null) => void) | null>(null);
  const registerHoverSubscriber = useCallback((fn: (stats: CandleBarStats | null) => void) => {
    hoverSubscriberRef.current = fn;
    return () => {
      if (hoverSubscriberRef.current === fn) {
        hoverSubscriberRef.current = null;
      }
    };
  }, []);
  const handleHoverCandle = useCallback((stats: CandleBarStats | null) => {
    hoverSubscriberRef.current?.(stats);
  }, []);

  // Initialize live data connection
  useEffect(() => {
    return initialize();
  }, [initialize]);

  // Mirror stockInfo in a ref for use in buildLiveTick without stale closure
  const stockInfoRef = useRef(stockInfo);
  useEffect(() => {
    stockInfoRef.current = stockInfo;

    // Race-condition correction: if todayOHLC arrives AFTER the first WebSocket tick
    // already seeded liveBarRef with open=ltp (because stockInfo wasn't ready yet),
    // patch liveBarRef with the real session open/high/low and push a corrected liveTick.
    if (!isMarketOpen()) return;
    if (stockInfo?.todayOHLC && intervalRef.current === 'day') {
      const tod = stockInfo.todayOHLC;
      const todayYmd = todayISTYmd(new Date());
      const curr = liveBarRef.current;
      if (curr && String(curr.time).slice(0, 10) === todayYmd) {
        const corrected: LiveTick = {
          ...curr,
          open: tod.open,
          high: Math.max(tod.high, curr.high, curr.close),
          low: Math.min(tod.low, curr.low, curr.close),
        };
        liveBarRef.current = corrected;
        setLiveTick({ ...corrected });
      }
    }
  }, [stockInfo]);

  // Reset live price when symbol changes
  const [prevSymbol, setPrevSymbol] = useState(symbol);
  if (prevSymbol !== symbol) {
    setPrevSymbol(symbol);
    setLivePrice(null);
  }
  useEffect(() => {
    liveBarRef.current = null;
  }, [symbol]);

  // Register instrumentKey with Upstox live WebSocket
  useEffect(() => {
    if (!symbol) return;
    const upperSymbol = symbol.toUpperCase();
    if (stockInfo?.instrumentKey) {
      subscribeToInstruments([{ instrumentKey: stockInfo.instrumentKey, symbol: upperSymbol }]);
    }
  }, [symbol, stockInfo?.instrumentKey, subscribeToInstruments]);

  // Throttled application of live price updates to the active candlestick
  const latestLtpRef = useRef<number | null>(null);
  const candleUpdateTimerRef = useRef<NodeJS.Timeout | null>(null);

  /**
   * Build a LiveTick from the latest known candle + current LTP.
   * This does NOT touch React state — it produces the small object
   * that TradingViewChart consumes via series.update().
   */
  const buildLiveTick = useCallback((ltp: number): LiveTick | null => {
    if (!isMarketOpen()) return null;
    const prevCandles = candlesRef.current;
    if (!prevCandles || prevCandles.length === 0) return null;
    const last = prevCandles[prevCandles.length - 1];
    const now = new Date();
    const iv = intervalRef.current;

    if (iv === '5minute') {
      const IST_OFFSET_SECONDS = 19800;
      const nowSeconds = Math.floor(now.getTime() / 1000) + IST_OFFSET_SECONDS;
      const current5mBucket = Math.floor(nowSeconds / 300) * 300;
      const lastTimeNum = Number(last.time);

      if (current5mBucket > lastTimeNum) {
        // New 5m candle has opened
        const tick: LiveTick = { time: current5mBucket, open: ltp, high: ltp, low: ltp, close: ltp, volume: 0 };
        liveBarRef.current = tick;
        return tick;
      }
      // Update the current 5m candle — running high/low from last known candle
      const tick: LiveTick = {
        time: lastTimeNum,
        open: last.open,
        high: Math.max(last.high, ltp),
        low: Math.min(last.low, ltp),
        close: ltp,
        volume: last.volume,
      };
      liveBarRef.current = tick;
      return tick;
    }

    if (iv === 'day') {
      const todayYmd = todayISTYmd(now);
      const lastTimeStr = String(last.time).slice(0, 10);

      if (todayYmd > lastTimeStr) {
        // Today's candle not yet in historical data — need to synthesize it
        const todayOHLC = stockInfoRef.current?.todayOHLC;
        const prev = liveBarRef.current;

        let open: number;
        let high: number;
        let low: number;
        let volume: number;

        if (prev && String(prev.time).slice(0, 10) === todayYmd) {
          // Accumulate from existing live bar for today
          open = prev.open;
          high = Math.max(prev.high, ltp);
          low = Math.min(prev.low, ltp);
          volume = prev.volume;
        } else if (todayOHLC) {
          // Initialize from the real OHLC data fetched via /market-quote/ohlc
          open = todayOHLC.open;
          high = Math.max(todayOHLC.high, ltp);
          low = Math.min(todayOHLC.low, ltp);
          volume = todayOHLC.volume;
        } else {
          // No reference data — best effort: open=ltp (first tick of day)
          open = ltp;
          high = ltp;
          low = ltp;
          volume = 0;
        }

        const tick: LiveTick = { time: todayYmd, open, high, low, close: ltp, volume };
        liveBarRef.current = tick;
        return tick;
      }
    }

    if (iv === 'week') {
      const todayYmd = todayISTYmd(now);
      const currentWeekMonday = getMondayOfWeek(todayYmd);
      const lastTimeStr = String(last.time).slice(0, 10);

      if (currentWeekMonday > lastTimeStr) {
        // Current week's candle not yet in historical data — synthesize new weekly bar
        const prev = liveBarRef.current;
        let open = ltp, high = ltp, low = ltp, volume = 0;
        if (prev && String(prev.time).slice(0, 10) === currentWeekMonday) {
          open = prev.open;
          high = Math.max(prev.high, ltp);
          low = Math.min(prev.low, ltp);
          volume = prev.volume;
        }
        const tick: LiveTick = { time: currentWeekMonday, open, high, low, close: ltp, volume };
        liveBarRef.current = tick;
        return tick;
      }
    }

    if (iv === 'month') {
      const todayYmd = todayISTYmd(now);
      const currentMonthFirst = getFirstOfMonth(todayYmd);
      const lastTimeStr = String(last.time).slice(0, 10);

      if (currentMonthFirst > lastTimeStr) {
        // Current month's candle not yet in historical data — synthesize new monthly bar
        const prev = liveBarRef.current;
        let open = ltp, high = ltp, low = ltp, volume = 0;
        if (prev && String(prev.time).slice(0, 10) === currentMonthFirst) {
          open = prev.open;
          high = Math.max(prev.high, ltp);
          low = Math.min(prev.low, ltp);
          volume = prev.volume;
        }
        const tick: LiveTick = { time: currentMonthFirst, open, high, low, close: ltp, volume };
        liveBarRef.current = tick;
        return tick;
      }
    }

    // Daily (same-day bar present in history), week, or month:
    // Accumulate high/low from liveBarRef if it's for the same bar, else seed from historical or todayOHLC.
    const prev = liveBarRef.current;
    const lastTimeKey = String(last.time).slice(0, 10);
    const prevTimeKey = prev ? String(prev.time).slice(0, 10) : null;
    const todayYmdSameDay = iv === 'day' ? todayISTYmd(now) : null;
    const todayOHLCSameDay = (todayYmdSameDay === lastTimeKey) ? stockInfoRef.current?.todayOHLC : undefined;

    let baseOpen: number;
    let baseHigh: number;
    let baseLow: number;
    let baseVolume: number;

    if (prevTimeKey === lastTimeKey && prev) {
      // Continue accumulating from the existing live bar for this bar
      baseOpen = prev.open;
      baseHigh = prev.high;
      baseLow = prev.low;
      baseVolume = prev.volume;
    } else if (todayOHLCSameDay) {
      // First tick for a daily bar that's in history — prefer real-time OHLC over historical (may be stale)
      baseOpen = todayOHLCSameDay.open;
      baseHigh = todayOHLCSameDay.high;
      baseLow = todayOHLCSameDay.low;
      baseVolume = todayOHLCSameDay.volume;
    } else {
      // Weekly/monthly or no todayOHLC — seed from historical candle
      baseOpen = last.open;
      baseHigh = last.high;
      baseLow = last.low;
      baseVolume = last.volume;
    }

    const tick: LiveTick = {
      time: last.time,
      open: baseOpen,
      high: Math.max(baseHigh, ltp),
      low: Math.min(baseLow, ltp),
      close: ltp,
      volume: baseVolume,
    };
    liveBarRef.current = tick;
    return tick;
  }, []);

  const handleLivePriceUpdate = useCallback((ltp: number) => {
    if (!isMarketOpen()) return;
    latestLtpRef.current = ltp;
    // Throttle to ~200ms so we don't flood the chart on rapid ticks
    if (!candleUpdateTimerRef.current) {
      candleUpdateTimerRef.current = setTimeout(() => {
        candleUpdateTimerRef.current = null;
        const currentLtp = latestLtpRef.current;
        if (currentLtp !== null) {
          const tick = buildLiveTick(currentLtp);
          if (tick) setLiveTick(tick);
        }
      }, 200);
    }
  }, [buildLiveTick]);

  // Subscribe to WebSocket live price updates
  useEffect(() => {
    if (!symbol) return;
    const upperSymbol = symbol.toUpperCase();

    const unsubscribe = subscribeToPrices((updates: PriceUpdate[]) => {
      const match = updates.find(u => u.symbol.toUpperCase() === upperSymbol);
      if (match && match.ltp > 0) {
        setLivePrice({
          price: match.ltp,
          change: match.change,
          changePercent: match.changePercent,
        });
        handleLivePriceUpdate(match.ltp);
      }
    });

    return () => {
      unsubscribe();
      if (candleUpdateTimerRef.current) {
        clearTimeout(candleUpdateTimerRef.current);
        candleUpdateTimerRef.current = null;
      }
    };
  }, [symbol, subscribeToPrices, handleLivePriceUpdate]);

  const defaultCandleStats: CandleBarStats | null = liveTick
    ? {
        open: liveTick.open,
        high: liveTick.high,
        low: liveTick.low,
        close: liveTick.close,
        volume: liveTick.volume,
      }
    : candles.length > 0
    ? {
        open: candles[candles.length - 1].open,
        high: candles[candles.length - 1].high,
        low: candles[candles.length - 1].low,
        close: candles[candles.length - 1].close,
        volume: candles[candles.length - 1].volume,
      }
    : null;

  const handleIntervalChange = useCallback((newInterval: ChartInterval) => {
    setInterval(newInterval);
    setLiveTick(null);
    liveBarRef.current = null;
    hoverSubscriberRef.current?.(null);

    const upperSym = symbol.toUpperCase();
    const cached = queryClient.getQueryData<CandleCacheEntry>(['chart-candles', upperSym, newInterval]);
    if (cached && cached.candles.length > 0) {
      setCandles(cached.candles);
      hasMoreOlderRef.current = cached.hasMoreOlder;
    } else if (newInterval === 'week' || newInterval === 'month') {
      // Instant client-side aggregation from cached daily candles (0 ms, zero network call)
      const dailyCached = queryClient.getQueryData<CandleCacheEntry>(['chart-candles', upperSym, 'day']);
      if (dailyCached && dailyCached.candles.length > 0) {
        const derived = newInterval === 'week'
          ? aggregateDailyToWeekly(dailyCached.candles)
          : aggregateDailyToMonthly(dailyCached.candles);
        setCandles(derived);
        hasMoreOlderRef.current = dailyCached.hasMoreOlder;
        queryClient.setQueryData<CandleCacheEntry>(['chart-candles', upperSym, newInterval], {
          candles: derived,
          hasMoreOlder: dailyCached.hasMoreOlder,
          fetchedAt: dailyCached.fetchedAt,
        });
      } else {
        setCandles([]);
      }
    } else {
      setCandles([]);
    }

    const prefs = prefsRef.current;
    const savedPeriod = prefs.periodByInterval?.[newInterval];
    const hasManualZoom = Boolean(prefs.barSpacingByInterval?.[newInterval]);
    const isValidSaved = isPeriodValidForInterval(newInterval, savedPeriod ?? null);
    const nextPeriod = isValidSaved
      ? savedPeriod!
      : (hasManualZoom ? null : getDefaultPeriodForInterval(newInterval));
    setPeriod(nextPeriod);
    prefsRef.current = { ...prefs, interval: newInterval };
    saveChartPreferences({ interval: newInterval });
  }, [symbol, queryClient]);

  const handlePeriodChange = useCallback((newPeriod: ChartPeriod | null) => {
    setPeriod(newPeriod);
    const prefs = prefsRef.current;
    prefsRef.current = {
      ...prefs,
      period: newPeriod,
      periodByInterval: { ...prefs.periodByInterval, [interval]: newPeriod },
    };
    saveChartPreferences({
      period: newPeriod,
      periodByInterval: {
        [interval]: newPeriod,
      },
    });
    setResetZoomTrigger(prev => prev + 1);
  }, [interval]);

  const handleZoomChange = useCallback((barSpacing: number, isUserManualZoom = true, rightOffset?: number) => {
    // Only user manual zooms/pans should deselect period and persist barSpacing
    if (!isUserManualZoom) return;

    const clampedSpacing = Math.min(MAX_BAR_SPACING, Math.max(MIN_BAR_SPACING, barSpacing));
    setPeriod(null);
    const prefs = prefsRef.current;
    const nextBarSpacing = { ...prefs.barSpacingByInterval, [interval]: clampedSpacing };
    const nextRightOffset = typeof rightOffset === 'number'
      ? { ...prefs.rightOffsetByInterval, [interval]: rightOffset }
      : prefs.rightOffsetByInterval;
    prefsRef.current = {
      ...prefs,
      period: null,
      periodByInterval: { ...prefs.periodByInterval, [interval]: null },
      barSpacingByInterval: nextBarSpacing,
      rightOffsetByInterval: nextRightOffset,
    };
    setChartZoomPrefs({
      barSpacingByInterval: nextBarSpacing,
      rightOffsetByInterval: nextRightOffset,
    });
    saveChartPreferences({
      period: null,
      periodByInterval: { [interval]: null },
      barSpacingByInterval: {
        [interval]: clampedSpacing,
      },
      ...(typeof rightOffset === 'number' ? {
        rightOffsetByInterval: {
          [interval]: rightOffset,
        },
      } : {}),
    });
  }, [interval]);

  // Lock body scroll and keyboard shortcuts
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'd' || e.key === 'D') {
        handleIntervalChange('day');
      } else if (e.key === 'w' || e.key === 'W') {
        handleIntervalChange('week');
      } else if (e.key === 'm' || e.key === 'M') {
        handleIntervalChange('month');
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, handleIntervalChange]);

  // Load candles + meta via consolidated getChartBundle (1 Server Action round-trip) + React Query cache
  const fetchCandles = useCallback(async () => {
    const upperSym = symbol.toUpperCase();
    const metaCached = queryClient.getQueryData<ChartMetaCache>(['chart-meta', upperSym]);
    const candleCached = queryClient.getQueryData<CandleCacheEntry>(['chart-candles', upperSym, interval]);
    const ttl = CANDLE_CACHE_TTL_MS[interval];
    const isCandleFresh = candleCached && (Date.now() - candleCached.fetchedAt < ttl);

    if (candleCached && candleCached.candles.length > 0) {
      setCandles(candleCached.candles);
      hasMoreOlderRef.current = candleCached.hasMoreOlder;
      setLoading(false);
      if (isCandleFresh && metaCached) {
        setTrades(metaCached.trades);
        setStockInfo(metaCached.stockInfo);
        return;
      }
    } else if (interval === 'week' || interval === 'month') {
      const dailyCached = queryClient.getQueryData<CandleCacheEntry>(['chart-candles', upperSym, 'day']);
      if (dailyCached && dailyCached.candles.length > 0 && (Date.now() - dailyCached.fetchedAt < CANDLE_CACHE_TTL_MS.day)) {
        const derived = interval === 'week'
          ? aggregateDailyToWeekly(dailyCached.candles)
          : aggregateDailyToMonthly(dailyCached.candles);
        setCandles(derived);
        hasMoreOlderRef.current = dailyCached.hasMoreOlder;
        queryClient.setQueryData<CandleCacheEntry>(['chart-candles', upperSym, interval], {
          candles: derived,
          hasMoreOlder: dailyCached.hasMoreOlder,
          fetchedAt: dailyCached.fetchedAt,
        });
        setLoading(false);
        return;
      }
    }

    if (!candleCached || candleCached.candles.length === 0) {
      setLoading(true);
    }
    setError(null);
    loadingOlderRef.current = false;

    try {
      const toDate = todayISTYmd();
      const toDateObj = new Date(toDate + 'T00:00:00Z');
      let fromDate: string;

      if (interval === '5minute') {
        const fromDateObj = new Date(toDateObj);
        fromDateObj.setUTCDate(fromDateObj.getUTCDate() - 30);
        fromDate = fromDateObj.toISOString().split('T')[0];
      } else if (interval === 'day') {
        // Fast initial window: 3 years (+1y server SMA warm-up = 4y); older loaded on scroll/zoom
        const fromDateObj = new Date(toDateObj);
        fromDateObj.setUTCFullYear(fromDateObj.getUTCFullYear() - INITIAL_DAILY_LOOKBACK_YEARS);
        fromDate = fromDateObj.toISOString().split('T')[0];
      } else {
        const fromDateObj = new Date(toDateObj);
        fromDateObj.setUTCFullYear(fromDateObj.getUTCFullYear() - 10);
        fromDate = fromDateObj.toISOString().split('T')[0];
      }

      if (!metaCached) {
        // First open for this symbol: single consolidated Server Action call
        const bundle = await getChartBundle(symbol, interval, fromDate, toDate);
        const cleanData = sanitizeCandles(bundle.candles);
        const hasMoreOlder = computeHasMoreOlder(cleanData, fromDate, interval);
        hasMoreOlderRef.current = hasMoreOlder;
        setCandles(cleanData);
        setTrades(bundle.trades);
        setStockInfo(bundle.stockInfo);
        queryClient.setQueryData<ChartMetaCache>(['chart-meta', upperSym], {
          trades: bundle.trades,
          stockInfo: bundle.stockInfo,
        });
        queryClient.setQueryData<CandleCacheEntry>(['chart-candles', upperSym, interval], {
          candles: cleanData,
          hasMoreOlder,
          fetchedAt: Date.now(),
        });
        if (cleanData.length === 0) {
          setError('No historical candlestick data available for this symbol.');
        }
      } else {
        setTrades(metaCached.trades);
        setStockInfo(metaCached.stockInfo);
        const data = await getStockCandles(symbol, interval, fromDate, toDate);
        const cleanData = sanitizeCandles(data);
        const hasMoreOlder = computeHasMoreOlder(cleanData, fromDate, interval);
        hasMoreOlderRef.current = hasMoreOlder;
        setCandles(cleanData);
        queryClient.setQueryData<CandleCacheEntry>(['chart-candles', upperSym, interval], {
          candles: cleanData,
          hasMoreOlder,
          fetchedAt: Date.now(),
        });
        if (cleanData.length === 0) {
          setError('No historical candlestick data available for this symbol.');
        }
      }
    } catch {
      if (candlesRef.current.length === 0) {
        setError('Failed to load chart data.');
      }
      hasMoreOlderRef.current = false;
    } finally {
      setLoading(false);
    }
  }, [symbol, interval, queryClient]);

  // Prepend older candles when user zooms out or scrolls near the earliest candle
  const handleLoadOlderCandles = useCallback(async () => {
    const currentCandles = candlesRef.current;
    if (
      loadingOlderRef.current ||
      !hasMoreOlderRef.current ||
      interval === '5minute' ||
      currentCandles.length === 0
    ) {
      return;
    }

    loadingOlderRef.current = true;
    setLoadingOlder(true);

    try {
      const oldestCandle = currentCandles[0];
      const toDate = typeof oldestCandle.time === 'string'
        ? oldestCandle.time.slice(0, 10)
        : new Date(Number(oldestCandle.time) * 1000).toISOString().split('T')[0];

      const toDateObj = new Date(toDate + 'T00:00:00Z');
      const fromDateObj = new Date(toDateObj);
      fromDateObj.setUTCFullYear(fromDateObj.getUTCFullYear() - 7);
      const fromDate = fromDateObj.toISOString().split('T')[0];

      const older = await getStockCandles(symbol, interval, fromDate, toDate);
      const filteredOlder = older.filter(c => String(c.time).slice(0, 10) < toDate);

      if (filteredOlder.length === 0) {
        hasMoreOlderRef.current = false;
      } else {
        const hasMoreOlder = computeHasMoreOlder(filteredOlder, fromDate, interval);
        hasMoreOlderRef.current = hasMoreOlder;
        const upperSym = symbol.toUpperCase();
        setCandles(prev => {
          const merged = sanitizeCandles([...filteredOlder, ...prev]);
          queryClient.setQueryData<CandleCacheEntry>(['chart-candles', upperSym, interval], {
            candles: merged,
            hasMoreOlder,
            fetchedAt: Date.now(),
          });
          return merged;
        });
      }
    } catch (err) {
      console.error('Error fetching older candles:', err);
      hasMoreOlderRef.current = false;
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [symbol, interval, queryClient]);

  useEffect(() => {
    fetchCandles();
  }, [fetchCandles]);

  // If user selects 5Y or MAX while only the initial 3Y window is loaded, fetch older history automatically
  useEffect(() => {
    if ((period === '5Y' || period === 'MAX') && hasMoreOlderRef.current && interval !== '5minute') {
      handleLoadOlderCandles();
    }
  }, [period, interval, handleLoadOlderCandles]);

  // Periodic background candle sync during market hours (every 20 seconds)
  // Uses imperative liveTick when only the latest bar updated to avoid full setData() hiccups
  const silentFetchCandles = useCallback(async () => {
    if (!symbol) return;
    try {
      const toDate = todayISTYmd();
      const toDateObj = new Date(toDate + 'T00:00:00Z');
      const fromDateObj = new Date(toDateObj);
      fromDateObj.setUTCDate(fromDateObj.getUTCDate() - (interval === '5minute' ? 2 : 10));
      const fromDate = fromDateObj.toISOString().split('T')[0];

      const [freshCandles, freshInfo] = await Promise.all([
        getStockCandles(symbol, interval, fromDate, toDate).catch(() => []),
        getStockInfo(symbol).catch(() => null),
      ]);

      if (freshInfo) {
        setStockInfo(freshInfo);
      }

      if (freshCandles.length > 0) {
        const cleanFresh = sanitizeCandles(freshCandles);
        const current = candlesRef.current;
        if (current.length > 0 && cleanFresh.length > 0) {
          const lastCurrent = current[current.length - 1];
          const lastFresh = cleanFresh[cleanFresh.length - 1];
          const secondLastFresh = cleanFresh.length > 1 ? cleanFresh[cleanFresh.length - 2] : null;
          // If only the active tip bar changed, push imperatively via setLiveTick (zero full setData)
          if (
            String(lastFresh.time) === String(lastCurrent.time) &&
            (!secondLastFresh || String(secondLastFresh.time) <= String(lastCurrent.time))
          ) {
            setLiveTick({
              time: lastFresh.time,
              open: lastFresh.open,
              high: lastFresh.high,
              low: lastFresh.low,
              close: lastFresh.close,
              volume: lastFresh.volume,
            });
            return;
          }
        }
        const upperSym = symbol.toUpperCase();
        setCandles(prev => {
          const merged = !prev || prev.length === 0 ? cleanFresh : sanitizeCandles([...prev, ...cleanFresh]);
          queryClient.setQueryData<CandleCacheEntry>(['chart-candles', upperSym, interval], {
            candles: merged,
            hasMoreOlder: hasMoreOlderRef.current,
            fetchedAt: Date.now(),
          });
          return merged;
        });
      }
    } catch {
      // Silent failure for background poll
    }
  }, [symbol, interval, queryClient]);

  useEffect(() => {
    if (!symbol) return;
    const timer = window.setInterval(() => {
      if (isMarketOpen()) {
        silentFetchCandles();
      }
    }, 20_000);

    return () => window.clearInterval(timer);
  }, [symbol, silentFetchCandles]);

  // Price & change calculations (live WebSocket price takes priority)
  const currentPrice = livePrice?.price ?? stockInfo?.currentPrice ?? holding?.currentPrice;
  const changePercent = livePrice?.changePercent ?? stockInfo?.changePercent ?? holding?.dayChangePercent;
  const isPositive = (changePercent ?? 0) >= 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-3 md:p-4 pointer-events-none">
      {/* Backdrop */}
      <motion.div
        className="fixed inset-0 bg-overlay/80 backdrop-blur-sm pointer-events-auto"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        data-back-dismiss
          onClick={onClose}
      />

      {/* Modal Dialog */}
      <motion.div
        className="relative w-full h-full sm:w-[96vw] sm:h-[92vh] sm:max-w-[1536px] sm:max-h-[96vh] bg-card-alt border-0 sm:border sm:border-border rounded-none sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden z-10 pointer-events-auto"
        ref={panelRef}
        initial={source ? false : { opacity: 0, scale: 0.98, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 12 }}
        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
      >
        {/* Mobile Pull/Dismiss Handle */}
        <div className="sm:hidden flex justify-center items-center py-2 bg-muted/60 shrink-0 border-b border-border-subtle">
          <div className="w-10 h-1 rounded-full bg-highlight/25" />
        </div>

        {/* Header */}
        <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-border flex items-center justify-between gap-3 shrink-0 bg-muted/40">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-wrap">
            <h2 className="panel-title text-foreground">{symbol}</h2>
            {currentPrice !== undefined && (
              <div className="flex items-baseline gap-1.5 sm:gap-2 leading-none">
                <span className="text-base sm:text-xl font-bold text-foreground font-mono">
                  ₹{currentPrice.toFixed(2)}
                </span>
                {changePercent !== undefined && (
                  <span
                    className={`text-xs sm:text-sm font-bold tabular-nums ${
                      isPositive ? 'text-gain' : 'text-negative'
                    }`}
                  >
                    {isPositive ? '+' : ''}
                    {changePercent.toFixed(2)}%
                  </span>
                )}
              </div>
            )}
            {holding?.marketCapCategory && (() => {
              const cat = holding.marketCapCategory.toLowerCase();
              let cls = 'text-info-text bg-info/10 border-info/20';
              if (cat.includes('mid')) cls = 'text-brand-highlight-text bg-brand-highlight/10 border-brand-highlight/20';
              else if (cat.includes('small')) cls = 'text-chart-9-text bg-chart-9/10 border-chart-9/20';
              else if (cat.includes('micro')) cls = 'text-chart-10-text bg-chart-10/10 border-chart-10/20';
              else if (cat.includes('nano')) cls = 'text-nano bg-nano/10 border-nano/20';
              return (
                <span className={`text-[10px] sm:text-xs border px-2 py-0.5 rounded-md leading-none ${cls}`}>
                  {holding.marketCapCategory}
                </span>
              );
            })()}
            {holding?.sector && (
              <span className="text-[10px] sm:text-xs text-warning-text/90 bg-warning/10 border border-warning/20 px-2 py-0.5 rounded-md truncate max-w-[120px] sm:max-w-[200px] leading-none">
                {holding.sector}
              </span>
            )}
            {isMarketOpen() && (
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success/10 border border-success/20 text-[10px] text-gain font-semibold leading-none">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gain opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-success" />
                </span>
                <span>LIVE</span>
              </div>
            )}
          </div>

          {/* Right Controls: External links and Close */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={`https://www.tradingview.com/chart/?symbol=NSE:${symbol}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground bg-glass-fill hover:bg-highlight/10 border border-border rounded-lg transition-colors"
              title="Open full page on TradingView.com"
            >
              <span>TradingView</span>
              <ExternalLink className="size-3.5" aria-hidden />
            </a>

            <a
              href={`https://www.screener.in/company/${symbol}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground bg-glass-fill hover:bg-highlight/10 border border-border rounded-lg transition-colors"
              title="Screener.in"
            >
              <span>Screener</span>
              <ExternalLink className="size-3.5" aria-hidden />
            </a>

            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={onClose}
              aria-label="Close chart"
              className="text-muted-foreground bg-glass-fill hover:text-highlight hover:bg-glass-hover"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        {/* Modal Body: Chart Controls & Chart */}
        <div className="p-2 sm:p-4 md:p-5 flex-1 overflow-hidden flex flex-col gap-2 min-h-0">
          <div className="shrink-0">
            <ChartControlsWithHover
              interval={interval}
              period={period}
              onIntervalChange={handleIntervalChange}
              onPeriodChange={handlePeriodChange}
              loading={loading || loadingOlder}
              isLogScale={isLogScale}
              onToggleLogScale={handleToggleLogScale}
              defaultCandleStats={defaultCandleStats}
              registerHoverSubscriber={registerHoverSubscriber}
            />
          </div>

          {/* Chart Area - 100% fluidly stretches to fill remaining height */}
          <div className="flex-1 min-h-[280px] bg-inset/60 rounded-xl border border-border-subtle p-1 relative flex flex-col overflow-hidden">
            {loading && candles.length === 0 ? (
              <div className="w-full h-full flex-1 flex flex-col items-center justify-center gap-3">
                <span className="relative flex h-5 w-5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary-text opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-5 w-5 bg-primary"></span>
                </span>
                <span className="text-xs text-muted-foreground">Loading {symbol} candles...</span>
              </div>
            ) : error && candles.length === 0 ? (
              <div className="w-full h-full flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
                <p className="text-sm text-warning-text">{error}</p>
                <div className="flex items-center gap-3 text-xs text-muted-foreground mt-2">
                  <a
                    href={`https://www.tradingview.com/chart/?symbol=NSE:${symbol}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary-text hover:underline flex items-center gap-1"
                  >
                    View on TradingView <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                  <span>•</span>
                  <a
                    href={`https://www.screener.in/company/${symbol}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary-text hover:underline flex items-center gap-1"
                  >
                    View on Screener <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </div>
              </div>
            ) : (
              <TradingViewChart
                symbol={symbol}
                candles={candles}
                trades={trades}
                interval={interval}
                period={period}
                visibleIndicators={visibleIndicators}
                savedBarSpacing={chartZoomPrefs.barSpacingByInterval?.[interval]}
                savedRightOffset={chartZoomPrefs.rightOffsetByInterval?.[interval] ?? DEFAULT_RIGHT_OFFSET}
                isLogScale={isLogScale}
                onZoomChange={handleZoomChange}
                resetZoomTrigger={resetZoomTrigger}
                onNearStartOfData={handleLoadOlderCandles}
                onHoverCandle={handleHoverCandle}
                liveTick={liveTick}
                preSanitized
              />
            )}
          </div>

          {/* Mobile Footer Links */}
          <div className="sm:hidden flex items-center justify-between px-1 pt-1 text-xs text-muted-foreground shrink-0">
            <span className="text-[11px] text-dim">Press Esc to close</span>
            <div className="flex items-center gap-2">
              <a
                href={`https://www.tradingview.com/chart/?symbol=NSE:${symbol}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground"
              >
                TradingView
              </a>
              <span>|</span>
              <a
                href={`https://www.screener.in/company/${symbol}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground"
              >
                Screener
              </a>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function computeHasMoreOlder(candles: CandleData[], requestedFromDate: string, interval: ChartInterval): boolean {
  if (candles.length === 0 || interval === '5minute') return false;
  const requestedFromTime = new Date(requestedFromDate).getTime();
  const actualOldestTime = new Date(String(candles[0].time).slice(0, 10)).getTime();
  const daysDiff = (actualOldestTime - requestedFromTime) / (1000 * 60 * 60 * 24);
  return daysDiff <= 45;
}

export default function StockChartModal({
  source,
  symbol,
  isOpen,
  onClose,
  holding,
  privacyMode = false,
}: StockChartModalProps) {
  // Preload chart engine chunk once mounted so first modal open feels instant
  useEffect(() => {
    void loadTradingViewChart();
  }, []);

  return (
    <AnimatePresence>
      {isOpen && symbol ? (
        <StockChartModalContent
          source={source}
          key={symbol}
          symbol={symbol}
          onClose={onClose}
          holding={holding}
          privacyMode={privacyMode}
        />
      ) : null}
    </AnimatePresence>
  );
}
