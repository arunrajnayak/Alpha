'use client';

import MarketSkeleton, { IndexPlaceholder } from './MarketSkeleton';
import type { MoodReading } from '@/lib/live-mood';
import MarketMoodPanel, { moodKey } from '@/components/market/MarketMood';
import { useQueryClient } from '@tanstack/react-query';

import { useState, useEffect, useCallback, useRef, useMemo, useTransition } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import dynamic from 'next/dynamic';
import { fetchMarketOverview, fetchAllIndexSummaries } from '@/app/actions/market-overview';
import type { MarketOverviewData } from '@/app/actions/market-overview';
import { isMarketOpen, isPreOpenSession } from '@/lib/market-status-utils';
import { todayISTYmd } from '@/lib/tz';
import AdvanceDecline from '@/components/market/AdvanceDecline';
import TopMovers from '@/components/market/TopMovers';
import IntradayDynamicsMovers from '@/components/market/IntradayDynamicsMovers';
import IndexSidebar from '@/components/market/IndexSidebar';
import IntradayMarketBreadthChart from '@/components/market/IntradayMarketBreadthChart';
import StockMovesDistributionChart from '@/components/market/StockMovesDistributionChart';
import AthDistributionChart from '@/components/market/AthDistributionChart';
import { isMoodSessionOpen } from '@/app/actions/market-mood';
import { fetchNSEMarketBreadth, getIntradayMarketBreadth } from '@/app/actions/market-breadth';
import type { NSEMarketBreadthData, IntradayMarketBreadthData } from '@/app/actions/market-breadth';
import { useLiveData } from '@/context/LiveDataContext';
import { PriceUpdate } from '@/hooks/useUpstoxStream';
import { logger } from '@/lib/logger';

const marketLogger = logger.scope('Market');

const SectoralHeatmap = dynamic(() => import('@/components/market/SectoralHeatmap'), {
  loading: () => <div className="h-[400px] bg-muted/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

const MarketHeatmap = dynamic(() => import('@/components/market/MarketHeatmap'), {
  loading: () => <div className="h-[500px] bg-muted/50 rounded-2xl animate-pulse" />,
  ssr: false,
});

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } },
};

interface IndexSummary {
  name: string;
  shortName: string;
  category: string;
  value: number;
  change: number;
  changePercent: number;
  instrumentKey: string;
}

function getInstruments(data: MarketOverviewData | null) {
  return (data?.constituents ?? []).map(({ instrumentKey, symbol }) => ({ instrumentKey, symbol }));
}

const UPDATE_INTERVAL_MS = 5000; // Batch UI updates every 5 seconds (matches Live page)

interface MarketOverviewClientProps {
  initialSummaries?: IndexSummary[];
  initialData?: MarketOverviewData | null;
  overviewRequest?: Promise<MarketOverviewData | null>;
  intradayRequest?: Promise<IntradayMarketBreadthData | null>;
  initialTokenStatus?: { hasToken: boolean; message?: string } | null;
  initialBreadthData?: NSEMarketBreadthData | null;
  children?: React.ReactNode;
  initialIntradayData?: IntradayMarketBreadthData | null;
  embedded?: boolean;
}

export default function MarketOverviewClient({
  initialSummaries = [],
  initialData = null,
  overviewRequest, intradayRequest,
  initialTokenStatus = null,
  initialBreadthData = null,
  children,
  initialIntradayData = null,
  embedded = false,
}: MarketOverviewClientProps) {
  const queryClient = useQueryClient();
  const firstOverview = useRef(overviewRequest);
  const firstIntraday = useRef(intradayRequest);
  const pending = useRef(new Set<string>());
  const [selectedIndex, setSelectedIndex] = useState('NIFTY Total Market');
  const [indexSummaries, setIndexSummaries] = useState<IndexSummary[]>(initialSummaries);
  const [data, setData] = useState<MarketOverviewData | null>(initialData);
  // Membership changes only on REST snapshots, never on streaming price ticks.
  const [instruments, setInstruments] = useState(() => getInstruments(initialData));
  const [breadthData, setBreadthData] = useState<NSEMarketBreadthData | null>(initialBreadthData);
  const [breadthLoading, setBreadthLoading] = useState(!initialBreadthData);
  const [intradayData, setIntradayData] = useState<IntradayMarketBreadthData | null>(initialIntradayData);
  const intradayDataRef = useRef(intradayData);
  useEffect(() => { intradayDataRef.current = intradayData; }, [intradayData]);
  const [intradayLoading, setIntradayLoading] = useState(!initialIntradayData);
  const [loading, setLoading] = useState(!initialData); // True when no SSR data
  const [loadError, setLoadError] = useState<string | null>(null); // Track fetch errors for display
  const [summariesLoading, setSummariesLoading] = useState(initialSummaries.length === 0);
  const [isMobile, setIsMobile] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  
  const [tokenStatus, setTokenStatus] = useState<{ hasToken: boolean; message?: string } | null>(initialTokenStatus);
  
  // Shared WebSocket stream from LiveDataContext
  const { streamStatus, subscribeToPrices, subscribeToInstruments, initialize, data: liveContextData } = useLiveData();
  useEffect(() => {
    initialize({ tokenValid: tokenStatus?.hasToken });
  }, [initialize, tokenStatus?.hasToken]);

  // Market status: real-time session resolver combining time checks with API state
  const resolveMarketStatus = useCallback((): 'OPEN' | 'PRE_OPEN' | 'CLOSED' => {
    // 1. If regular trading hours (09:15 - 15:40 IST on weekdays), it is definitely OPEN
    if (isMarketOpen()) return 'OPEN';
    // 2. If pre-open hours (09:00 - 09:15 IST on weekdays), it is PRE_OPEN
    if (isPreOpenSession()) return 'PRE_OPEN';
    // 3. Fallback to API status if provided, but guard against stale PRE_OPEN outside pre-open hours
    const apiStatus = breadthData?.marketStatus || data?.marketStatus || liveContextData?.marketStatus;
    if (apiStatus === 'OPEN' || apiStatus === 'PRE_OPEN' || apiStatus === 'CLOSED') {
      if (apiStatus === 'PRE_OPEN' && !isPreOpenSession()) {
        return isMarketOpen() ? 'OPEN' : 'CLOSED';
      }
      return apiStatus;
    }
    return 'CLOSED';
  }, [breadthData?.marketStatus, data?.marketStatus, liveContextData?.marketStatus]);

  const [currentMarketStatus, setCurrentMarketStatus] = useState<'OPEN' | 'PRE_OPEN' | 'CLOSED'>(resolveMarketStatus);

  useEffect(() => {
    setCurrentMarketStatus(resolveMarketStatus());
  }, [resolveMarketStatus]);

  const isMarketCurrentlyActive = currentMarketStatus === 'OPEN' || currentMarketStatus === 'PRE_OPEN';
  const marketActiveRef = useRef(isMarketCurrentlyActive);
  useEffect(() => { marketActiveRef.current = isMarketCurrentlyActive; }, [isMarketCurrentlyActive]);

  // Streaming buffers
  const pendingUpdatesRef = useRef<Map<string, PriceUpdate>>(new Map());
  const updateTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastBatchAppliedRef = useRef<number>(0);

  // Refs for avoiding stale closures and unnecessary effect restarts
  const isVisibleRef = useRef(true);
  const selectedIndexRef = useRef(selectedIndex);
  useEffect(() => { selectedIndexRef.current = selectedIndex; }, [selectedIndex]);

  // Heatmap section visibility — for 1-minute auto-refresh
  const heatmapSectionRef = useRef<HTMLDivElement>(null);
  const heatmapVisibleRef = useRef(false);
  const [heatmapsReady, setHeatmapsReady] = useState(false);

  // Responsive check
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Set formatted last updated time
  const updateTimestamp = useCallback(() => {
    setLastUpdated(new Date().toLocaleTimeString('en-IN', { 
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
    }));
  }, []);

  // Initial timestamp set
  useEffect(() => {
    if (!lastUpdated) updateTimestamp();
  }, [lastUpdated, updateTimestamp]);

  // Fetch index summaries (REST fallback)
  const loadSummaries = useCallback(async (showLoading = true) => {
    if (pending.current.has('summaries')) return;
    pending.current.add('summaries');
    try {
      if (showLoading) setSummariesLoading(true);
      const res = await fetchAllIndexSummaries();
      if (res.summaries.length > 0) {
        setIndexSummaries(res.summaries);
      }
      if (res.tokenStatus) {
        setTokenStatus(res.tokenStatus);
      }
    } catch (err) {
      marketLogger.error('Failed to load index summaries:', err);
    } finally {
      pending.current.delete('summaries');
      if (showLoading) setSummariesLoading(false);
    }
  }, []);

  // Fetch intraday breadth line series (today or latest available trading session)
  const loadIntradayBreadth = useCallback(async () => {
    if (pending.current.has('intraday')) return;
    pending.current.add('intraday');
    try {
      const request = firstIntraday.current;
      firstIntraday.current = undefined;
      const res = (await request) ?? await getIntradayMarketBreadth();
      const today = todayISTYmd();
      // If market is currently open today, ensure we show today's data
      if (isMarketOpen()) {
        if (res.date === today) {
          setIntradayData(res);
        } else {
          // If server returned previous day but market is open today, shift cleanly to today
          setIntradayData({
            date: today,
            isToday: true,
            points: [],
          });
        }
      } else {
        setIntradayData(res);
      }
    } catch (err) {
      marketLogger.error('Failed to load intraday breadth:', err);
    } finally {
      pending.current.delete('intraday');
      setIntradayLoading(false);
    }
  }, []);

  // Initial load of intraday breadth if not provided via SSR
  useEffect(() => {
    if (!initialIntradayData) {
      loadIntradayBreadth();
    }
  }, [initialIntradayData, loadIntradayBreadth]);

  const publishMood = useCallback((mood: MoodReading) => {
    queryClient.setQueryData<MoodReading | null>(moodKey, current => {
      if (!current || current.date < mood.date) return mood;
      if (current.date > mood.date || current.status === 'confirmed' || current.status === 'awaiting') return current;
      if ((current.asOf ?? 0) > (mood.asOf ?? 0)) return current;
      if (current.asOf === mood.asOf && mood.status !== 'delayed') return current;
      return mood;
    });
  }, [queryClient]);

  useEffect(() => {
    if (initialBreadthData?.mood) publishMood(initialBreadthData.mood);
  }, [initialBreadthData, publishMood]);

  // Fetch NSE-wide market breadth & moves distribution (10s live poll)
  const loadBreadth = useCallback(async (force = false) => {
    if (pending.current.has('breadth')) return;
    pending.current.add('breadth');
    try {
      const res = await fetchNSEMarketBreadth(force);
      if (res.mood) publishMood(res.mood);
      const current = queryClient.getQueryData<MoodReading>(moodKey);
      if (res.marketStatus === 'OPEN' && current &&
          ((!res.isLive && current.status === 'live') || current.status === 'confirmed')) {
        queryClient.setQueryData<MoodReading>(moodKey, { ...current, status: 'delayed' });
      }
      if (res.marketStatus === 'CLOSED' && (current?.status === 'live' || current?.status === 'delayed')) {
        void queryClient.invalidateQueries({ queryKey: moodKey });
      }
      if (res && res.total > 0) {
        setBreadthData((prev) => {
          // If the new result has full universe (>= 3000), always update
          if (res.total >= 3000) return res;
          // If new result has degraded total (< 3000) but we already had full universe, preserve previous
          if (prev && prev.total >= 3000) {
            return { ...prev, marketStatus: res.marketStatus, tokenStatus: res.tokenStatus };
          }
          return res;
        });
      }

      // If market is active and we have full live breadth (>= 3000), update/append current minute into intradayData points
      if (res.isLive && res.total >= 3000) {
        setIntradayData((prev) => {
          const today = todayISTYmd();
          const timeStr = new Date().toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          const newPoint = {
            time: timeStr,
            timestamp: new Date().toISOString(),
            advances: res.advances,
            declines: res.declines,
            unchanged: res.unchanged,
            total: res.total,
            netAdvances: res.netAdvances,
            adRatio: res.adRatio,
          };

          // If no previous intraday data, or if it was for a previous day:
          // SHIFT TO NEW DAY: start fresh with [newPoint], do NOT append to yesterday's graph!
          if (!prev || prev.date !== today || !prev.isToday) {
            return {
              date: today,
              isToday: true,
              points: [newPoint],
            };
          }

          const existing = [...prev.points];
          if (existing.length > 0 && existing[existing.length - 1].time === timeStr) {
            existing[existing.length - 1] = newPoint;
          } else {
            existing.push(newPoint);
          }
          return { ...prev, points: existing, isToday: true };
        });
      }
    } catch (err) {
      marketLogger.error('Failed to load NSE breadth:', err);
    } finally {
      pending.current.delete('breadth');
      setBreadthLoading(false);
    }
  }, [publishMood, queryClient]);

  // Initial load of breadth if not provided via SSR
  useEffect(() => {
    if (!initialBreadthData) {
      loadBreadth();
    }
  }, [initialBreadthData, loadBreadth]);

  // An exchange-announced special session can start outside the static weekday window.
  useEffect(() => {
    if (isMarketCurrentlyActive) return;
    const check = async () => {
      if (!isVisibleRef.current || marketActiveRef.current) return;
      if (await isMoodSessionOpen().catch(() => false)) void loadBreadth(true);
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [isMarketCurrentlyActive, loadBreadth]);

  // 10s auto-refresh interval — ONLY runs when market is active!
  useEffect(() => {
    if (!isMarketCurrentlyActive) return;

    const timer = setInterval(() => {
      if (!isVisibleRef.current || !marketActiveRef.current) return;
      loadBreadth();
    }, 10000);

    return () => clearInterval(timer);
  }, [isMarketCurrentlyActive, loadBreadth]);

  // Auto-fetch summaries on mount when no SSR data provided (embedded mode)
  useEffect(() => {
    if (initialSummaries.length === 0) loadSummaries(true);
  }, [initialSummaries.length, loadSummaries]);

  // Mount the expensive treemaps once, shortly before they scroll into view.
  useEffect(() => {
    const el = heatmapSectionRef.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      heatmapVisibleRef.current = true;
      const frame = requestAnimationFrame(() => setHeatmapsReady(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      heatmapVisibleRef.current = entry.isIntersecting;
      if (entry.isIntersecting) setHeatmapsReady(true);
    }, { rootMargin: '400px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [summariesLoading]);

  const pendingOverview = useRef<string | null>(null);
  // Request counter to cancel stale in-flight requests on rapid index switching
  const activeRequestIdRef = useRef<number>(0);

  // Fetch data for selected index (REST)
  const loadData = useCallback(async (indexName: string, showLoading = true) => {
    if (pendingOverview.current === indexName) return;
    pendingOverview.current = indexName;
    const requestId = ++activeRequestIdRef.current;
    try {
      if (showLoading) setLoading(true);
      setLoadError(null);
      const request = firstOverview.current;
      firstOverview.current = undefined;
      const result = request && indexName === 'NIFTY Total Market'
        ? await request : await fetchMarketOverview(indexName);
      if (requestId !== activeRequestIdRef.current) return; // Discard stale response
      if (result) {
        // Success — clear any previous error
        setLoadError(null);
        setData(result);
        const next = getInstruments(result);
        setInstruments(prev => prev.length === next.length && prev.every((item, i) =>
          item.instrumentKey === next[i].instrumentKey && item.symbol === next[i].symbol
        ) ? prev : next);
        updateTimestamp();
        if (result.tokenStatus) {
          setTokenStatus(result.tokenStatus);
        }
      } else {
        // fetchMarketOverview returned null
        marketLogger.warn(`fetchMarketOverview returned null for ${indexName}`);
        setLoadError(`Could not load data for ${indexName}. Constituent list may be unavailable.`);
      }
    } catch (err) {
      if (requestId !== activeRequestIdRef.current) return;
      marketLogger.error(`Failed to load market data for ${indexName}:`, err);
      setLoadError(`Failed to load ${indexName} data. Please retry.`);
    } finally {
      if (requestId === activeRequestIdRef.current) {
        pendingOverview.current = null;
        setLoading(false);
      }
    }
  }, [updateTimestamp]);

  // Load data when index changes (skip on first mount only when SSR data was provided)
  const previousIndex = useRef(initialData?.indexName);
  useEffect(() => {
    if (previousIndex.current === selectedIndex) return;
    previousIndex.current = selectedIndex;
    loadData(selectedIndex);
  }, [selectedIndex, loadData]);

  // Monitor market session transitions (e.g. 09:00 PRE_OPEN, 09:15 OPEN, 15:40 CLOSED)
  // Ensures that transitioning from PRE_OPEN to OPEN happens automatically in real-time
  // without requiring a manual page refresh.
  const prevMarketStatusRef = useRef(currentMarketStatus);
  useEffect(() => {
    const checkTransition = () => {
      if (!isVisibleRef.current) return;
      const nextStatus = resolveMarketStatus();
      if (nextStatus !== prevMarketStatusRef.current) {
        const prev = prevMarketStatusRef.current;
        prevMarketStatusRef.current = nextStatus;
        marketLogger.info(`[MarketOverview] Session transition detected: ${prev} -> ${nextStatus}`);
        setCurrentMarketStatus(nextStatus);

        // Transition from PRE_OPEN to OPEN (or session boundary)
        // Automatically trigger immediate full refresh without user needing to reload!
        if (nextStatus === 'OPEN') {
          const today = todayISTYmd();
          setIntradayData((curr) => {
            if (!curr || curr.date !== today || !curr.isToday) {
              return { date: today, isToday: true, points: [] };
            }
            return curr;
          });
        }
        loadBreadth(true);
        loadData(selectedIndexRef.current, false);
        loadSummaries(false);
        loadIntradayBreadth();
      }
    };

    // Check every 3 seconds for precise boundary transition
    const intervalId = setInterval(checkTransition, 3000);
    return () => clearInterval(intervalId);
  }, [resolveMarketStatus, loadBreadth, loadData, loadSummaries, loadIntradayBreadth]);

  // Keep a ref to indexSummaries to avoid stale closures in applyBatchedUpdates
  const indexSummariesRef = useRef(indexSummaries);
  useEffect(() => {
    indexSummariesRef.current = indexSummaries;
  }, [indexSummaries]);

  // Handle batched streaming updates to avoid UI stutter
  // Wrapped in startTransition so streaming updates don't block user interactions
  const applyBatchedUpdates = useCallback(() => {
    const updates = pendingUpdatesRef.current;
    if (updates.size === 0) return;

    // Swap out pending map atomically — no need to copy
    const updateMap = updates;
    pendingUpdatesRef.current = new Map();
    lastBatchAppliedRef.current = Date.now();

    startTransition(() => {
      // 1. Update Index Summaries
      setIndexSummaries(prev => {
        let changed = false;
        const next = prev.map(idx => {
          const update = updateMap.get(idx.instrumentKey) || updateMap.get(idx.name) || updateMap.get(idx.shortName);
          if (!update || !update.ltp || update.ltp <= 0) return idx;
          if (update.ltp === idx.value && !update.previousClose) return idx;

          const prevClose = update.previousClose || idx.value - idx.change;
          const change = update.ltp - prevClose;
          if (update.ltp === idx.value && change === idx.change) return idx;

          changed = true;
          return {
            ...idx,
            value: update.ltp,
            change,
            changePercent: prevClose > 0 ? (change / prevClose) * 100 : 0,
          };
        });
        return changed ? next : prev;
      });

      // 2. Update Main Data (if available)
      setData(currentData => {
        if (!currentData) return currentData;

        let anyConstituentChanged = false;

        const updatedConstituents = currentData.constituents.map(c => {
          const update = updateMap.get(c.instrumentKey) || updateMap.get(c.symbol);
          if (!update) return c;

          const activePrice = (update.iep && update.iep > 0) ? update.iep : update.ltp;
          if (!activePrice || activePrice <= 0) return c;

          const prevClose = update.previousClose || c.prevClose;
          if (activePrice === c.lastPrice && prevClose === c.prevClose) return c;
          anyConstituentChanged = true;
          const change = activePrice - prevClose;
          const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;

          return {
            ...c,
            lastPrice: activePrice,
            change,
            changePercent,
            prevClose,
          };
        });

        // Update index value if its update is in this batch
        let newIndexValue = currentData.indexValue;
        let newIndexChange = currentData.indexChange;
        let newIndexChangePercent = currentData.indexChangePercent;

        const selected = indexSummariesRef.current.find(s => s.name === currentData.indexName);
        const selectedIndexSummaryUpdate = selected
          ? updateMap.get(selected.instrumentKey) ?? updateMap.get(selected.name) ?? updateMap.get(selected.shortName)
          : undefined;

        if (selectedIndexSummaryUpdate && selectedIndexSummaryUpdate.ltp && selectedIndexSummaryUpdate.ltp > 0) {
          const prevClose = selectedIndexSummaryUpdate.previousClose || currentData.indexValue - currentData.indexChange;
          newIndexValue = selectedIndexSummaryUpdate.ltp;
          newIndexChange = newIndexValue - prevClose;
          newIndexChangePercent = prevClose > 0 ? (newIndexChange / prevClose) * 100 : 0;
        }

        if (!anyConstituentChanged) {
          if (newIndexValue === currentData.indexValue && newIndexChange === currentData.indexChange) return currentData;
          return {
            ...currentData,
            indexValue: newIndexValue,
            indexChange: newIndexChange,
            indexChangePercent: newIndexChangePercent,
          };
        }

        // Recalculate advance/decline (cheap — O(n) pass, no sort)
        let advancing = 0;
        let declining = 0;
        let unchanged = 0;
        for (const c of updatedConstituents) {
          if (c.changePercent > 0.01) advancing++;
          else if (c.changePercent < -0.01) declining++;
          else unchanged++;
        }

        // Store constituents unsorted — sorting moved to useMemo below
        return {
          ...currentData,
          indexValue: newIndexValue,
          indexChange: newIndexChange,
          indexChangePercent: newIndexChangePercent,
          constituents: updatedConstituents,
          advancing,
          declining,
          unchanged,
        };
      });
    });

    // Call updateTimestamp AFTER the transition (not inside a setState updater)
    updateTimestamp();

  }, [updateTimestamp, startTransition]); // No stale dependencies — uses refs for external state

  // Heatmap throttle removed — with 5s batching, data.constituents only changes every 5s
  // so the TreeMap naturally re-renders at the right cadence without a separate throttle.

  // Buffer incoming WebSocket ticks — skip when tab is hidden
  const handlePriceUpdate = useCallback((updates: PriceUpdate[]) => {
    if (!isVisibleRef.current) return; // Don't buffer when tab is hidden

    for (const update of updates) {
      pendingUpdatesRef.current.set(update.symbol, update);
      if (update.instrumentKey) {
        pendingUpdatesRef.current.set(update.instrumentKey, update);
      }
    }
    
    const now = Date.now();
    const timeSinceLastBatch = now - lastBatchAppliedRef.current;
    
    if (!updateTimerRef.current) {
      const delay = timeSinceLastBatch >= UPDATE_INTERVAL_MS ? 0 : UPDATE_INTERVAL_MS - timeSinceLastBatch;
      updateTimerRef.current = setTimeout(() => {
        updateTimerRef.current = null;
        applyBatchedUpdates();
      }, delay);
    }
  }, [applyBatchedUpdates]);

  // Stream Status
  const [isVisible, setIsVisible] = useState(true);

  // Monitor tab visibility — flush pending updates and reload if day shifted when tab becomes visible
  useEffect(() => {
    const handleVisibilityChange = () => {
      const visible = !document.hidden;
      setIsVisible(visible);
      isVisibleRef.current = visible;
      // Flush any pending updates when tab becomes visible again
      if (visible) {
        if (pendingUpdatesRef.current.size > 0) {
          applyBatchedUpdates();
        }
        // If tab was in background and date has shifted (e.g. overnight or market start), sync intraday breadth
        const today = todayISTYmd();
        if (intradayDataRef.current && intradayDataRef.current.date !== today && isMarketOpen()) {
          loadIntradayBreadth();
        }
        if (marketActiveRef.current || isMarketOpen()) loadBreadth(true);
        void queryClient.invalidateQueries({ queryKey: moodKey });
      }
    };
    
    if (document.hidden) handleVisibilityChange();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [applyBatchedUpdates, loadIntradayBreadth, loadBreadth, queryClient]);

  const showStreaming = isVisible && isMarketCurrentlyActive && !!tokenStatus?.hasToken;

  useEffect(() => {
    if (showStreaming) {
      return subscribeToPrices(handlePriceUpdate);
    }
  }, [showStreaming, subscribeToPrices, handlePriceUpdate]);

  useEffect(() => {
    if (showStreaming && instruments.length) subscribeToInstruments(instruments);
  }, [showStreaming, instruments, subscribeToInstruments]);

  const constituents = data?.constituents;
  const sortedConstituents = useMemo(() => {
    if (!heatmapsReady || isMobile || !constituents) return [];
    return [...constituents].sort((a, b) => b.changePercent - a.changePercent);
  }, [constituents, heatmapsReady, isMobile]);

  const isStreaming = showStreaming && streamStatus === 'connected';

  // One polling schedule prevents duplicate fallback requests every minute.
  useEffect(() => {
    if (!isVisible || !isMarketCurrentlyActive) return;
    const timer = setInterval(() => {
      if (!isVisibleRef.current) return;
      loadSummaries(false);
      if (!isStreaming || heatmapVisibleRef.current) {
        loadData(selectedIndexRef.current, false);
      }
    }, isStreaming ? 60000 : 10000);
    return () => clearInterval(timer);
  }, [isStreaming, isVisible, isMarketCurrentlyActive, loadData, loadSummaries]);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (updateTimerRef.current) clearTimeout(updateTimerRef.current);
    };
  }, []);

  const handleSelectIndex = useCallback((name: string) => {
    setSelectedIndex(name);
  }, []);

  if (summariesLoading && indexSummaries.length === 0) {
    return <MarketSkeleton embedded={embedded} />;
  }

  const renderContent = () => {
    if (loading && !data) return <IndexPlaceholder />;

    if (data) {
      return (
        <div className="flex-1 flex flex-col gap-4 md:gap-5 min-w-0">
          {/* Mobile-only compact stats row (heatmap is hidden on mobile, so stats still need to be shown) */}
          {isMobile && (
            <motion.div
              variants={itemVariants}
              className="flex flex-col gap-2.5 bg-card-alt/50 border border-border-subtle rounded-2xl p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-1 sm:gap-3">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
                  {data.indexName}
                </span>
                {data.indexValue > 0 && (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-bold text-foreground tabular-nums">
                      {data.indexValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </span>
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        data.indexChangePercent >= 0 ? 'text-gain' : 'text-negative'
                      }`}
                    >
                      {data.indexChangePercent >= 0 ? '+' : ''}
                      {data.indexChangePercent.toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>
              <AdvanceDecline
                advancing={data.advancing}
                declining={data.declining}
                unchanged={data.unchanged}
              />
            </motion.div>
          )}

          {/* Heatmap — stats integrated into card header on desktop */}
          {!isMobile && (
            <motion.div variants={itemVariants}>
              {!heatmapsReady || (loading && data.indexName !== selectedIndex) ? (
                <IndexPlaceholder />
              ) : (
                /* key forces full remount when index changes — prevents stale Nivo layout animation */
                <MarketHeatmap
                  key={data.indexName}
                  constituents={sortedConstituents}
                  isMobile={isMobile}
                  indexName={data.indexName}
                  indexValue={data.indexValue}
                  indexChangePercent={data.indexChangePercent}
                  advancing={data.advancing}
                  declining={data.declining}
                  unchanged={data.unchanged}
                  loading={loading}
                />
              )}
            </motion.div>
          )}
        </div>
      );
    }

    // No data state
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[40vh] gap-4 text-center">
        <div className="bg-warning/10 text-warning-text p-6 rounded-2xl border border-warning/20 max-w-md">
          <h3 className="font-semibold text-lg mb-2">No Data Available</h3>
          <p className="text-sm opacity-90">
            {tokenStatus && !tokenStatus.hasToken
              ? (tokenStatus.message || 'No valid Upstox token found. Please check your Upstox settings.')
              : (loadError || `Could not load constituents and market data for ${selectedIndex}. Please retry.`)}
          </p>
          <button
            onClick={() => loadData(selectedIndex)}
            className="mt-4 px-4 py-2 bg-highlight/10 hover:bg-highlight/20 rounded-lg text-sm font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  };


  return (
    <motion.div
      className="page-stack"
      variants={containerVariants}
      initial={false}
      animate="visible"
    >
      {/* Header — standalone only */}
      {!embedded && (
      <motion.div variants={itemVariants} initial={false} className="page-toolbar">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title">
              <span className="gradient-text">Markets health</span>
            </h1>
            <AnimatePresence mode="wait">
              {(currentMarketStatus === 'PRE_OPEN') ? (
                <motion.span
                  key="pre-open"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-warning/10 border border-warning/20 text-[10px] font-medium text-warning-text"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />
                  PRE-OPEN
                </motion.span>
              ) : isStreaming ? (
                <motion.span
                  key="live"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-success/10 border border-success/20 text-[10px] font-medium text-gain"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                  LIVE
                </motion.span>
              ) : streamStatus === 'connecting' ? (
                <motion.span
                  key="connecting"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-warning/10 border border-warning/20 text-[10px] font-medium text-warning-text"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />
                  CONNECTING
                </motion.span>
              ) : null}
            </AnimatePresence>
          </div>
          <AnimatePresence mode="wait">
            {lastUpdated && (
              <motion.p
                key={lastUpdated}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="text-[11px] text-dim mt-0.5"
              >
                Last updated: {lastUpdated}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <button
          onClick={() => {
            loadData(selectedIndex);
            loadSummaries();
            loadBreadth(true);
            loadIntradayBreadth();
            void queryClient.invalidateQueries({ queryKey: moodKey });
          }}
          disabled={loading || breadthLoading || intradayLoading}
          className="px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-accent/50 border border-border-subtle rounded-lg transition-all disabled:opacity-50"
        >
          {loading || breadthLoading || intradayLoading ? (
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 border-2 border-muted-foreground border-t-transparent rounded-full animate-spin" />
              Loading...
            </span>
          ) : 'Refresh'}
        </button>
      </motion.div>
      )}

      {!embedded && (
        <nav aria-label="Market sections" className="compact-controls grid grid-cols-3 gap-1 text-[11px] font-medium text-subtle sm:flex sm:flex-wrap sm:gap-2 sm:text-xs">
          {[
            ['mood', 'MMI'], ['movers', 'Movers'], ['indices', 'Indices & sectors'], ['ath', 'ATH distance'],
            ['health', 'Health trends'], ['activity', 'FII / DII'],
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`} className="flex items-center justify-center text-center rounded-lg border border-border bg-card-alt/50 px-1 py-1 sm:px-3 sm:py-2 hover:bg-muted hover:text-foreground focus-visible:outline-gain">
              {label}
            </a>
          ))}
        </nav>
      )}

      {/* Error Banner */}
      {loadError && (
        <motion.div variants={itemVariants} className="px-4 py-2.5 rounded-xl bg-warning/10 border border-warning/20 text-warning-text text-xs flex items-center gap-2">
          <span>{loadError}</span>
        </motion.div>
      )}

      {/* Section 1: All-NSE Market Breadth & Real-time Distributions */}
      {!embedded && (
        <motion.div variants={itemVariants} className="flex flex-col gap-2 sm:gap-4 md:gap-5">
          <MarketMoodPanel
            tape={(() => {
              const niftySummary = indexSummaries.find(
                s => s.instrumentKey === 'NSE_INDEX|Nifty 50' || s.name.toUpperCase() === 'NIFTY 50',
              );
              return breadthData || niftySummary
                ? {
                    adRatio: breadthData?.adRatio,
                    advPercent: breadthData?.advPercent,
                    niftyChangePct: niftySummary?.changePercent,
                  }
                : undefined;
            })()}
          />
          {/* Row 1: Market Breadth (Combined Stats + Intraday Trend, Full Width) */}
          <IntradayMarketBreadthChart
            points={intradayData?.points || []}
            breadth={breadthData}
            date={intradayData?.date}
            isToday={intradayData?.isToday}
            isLive={isMarketCurrentlyActive}
            loading={breadthLoading || intradayLoading}
          />

          {/* Row 2: Top 10 Gainers & Losers (Separate Cards) */}
          <div id="movers" className="scroll-mt-4">
            <TopMovers
              topGainers={breadthData?.topGainers || []}
              topLosers={breadthData?.topLosers || []}
              loading={breadthLoading}
            />
          </div>

          {/* Row 3: Intraday Dynamics (Top 5 from Day Low & High) */}
          <IntradayDynamicsMovers
            topRecoveries={breadthData?.topRecoveries || []}
            topFallers={breadthData?.topFallers || []}
            loading={breadthLoading}
          />

          {/* Row 4: Stock Moves Distribution (Full Width) */}
          <StockMovesDistributionChart
            distribution={breadthData?.distribution || []}
            medianMove={breadthData?.medianMove || 0}
            totalStocks={breadthData?.total || 0}
            loading={breadthLoading}
            isMobile={isMobile}
          />
        </motion.div>
      )}

      {/* Section 2: Index Constituents & Heatmap Header */}
      {!embedded && (
        <motion.div variants={itemVariants} id="indices" className="pt-2 scroll-mt-4">
          <div className="flex items-center gap-3 mb-1">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-highlight/10 to-transparent" />
            <h2 className="text-xs md:text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Index Constituents & Heatmap
            </h2>
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-highlight/10 to-transparent" />
          </div>
        </motion.div>
      )}

      {/* Sidebar + Content — horizontal layout on desktop, vertical on mobile */}
      <motion.div ref={heatmapSectionRef} variants={itemVariants} className="flex flex-col md:flex-row gap-2 md:gap-5">
        {/* Index Sidebar */}
        <IndexSidebar
          indices={indexSummaries}
          selectedIndex={selectedIndex}
          onSelectIndex={handleSelectIndex}
          isMobile={isMobile}
        />

        {/* Main Content */}
        {renderContent()}
      </motion.div>

      {/* Sectoral Heatmap — full width, below the sidebar+content area */}
      {indexSummaries.length > 0 && (
        <motion.div variants={itemVariants}>
          {heatmapsReady ? (
            <SectoralHeatmap
              indices={indexSummaries}
              isMobile={isMobile}
              onSelectIndex={handleSelectIndex}
            />
          ) : <div className="h-[350px] md:h-[400px] rounded-2xl bg-card-alt/50" />}
        </motion.div>
      )}

      {/* Section 3: Distance Away from ATH Distribution (Full Width) */}
      {!embedded && (
        <motion.div id="ath" className="scroll-mt-4" variants={itemVariants}>
          <AthDistributionChart
            distribution={breadthData?.athDistribution || []}
            totalStocks={breadthData?.athTrackedStocks || breadthData?.total || 0}
            loading={breadthLoading}
          />
        </motion.div>
      )}

      {children}
    </motion.div>
  );
}
