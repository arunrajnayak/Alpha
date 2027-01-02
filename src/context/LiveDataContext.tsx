'use client';

import { usePathname } from 'next/navigation';
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, startTransition } from 'react';
import { getLiveDashboardData, LiveDashboardData, LiveStockData, BreadthByCategory, IntradayPnLPoint } from '@/app/actions/live';
import { getLivePriceUpdates } from '@/app/actions/live-prices';
import { useUpstoxStream, PriceUpdate, StreamStatus } from '@/hooks/useUpstoxStream';
import { isMarketOpen, isPreOpenSession } from '@/lib/market-status-utils';
import { INDEX_KEYS, applyIndexTicks } from '@/lib/upstox/indices';
import { logger } from '@/lib/logger';
import { access, lockKey } from '@/lib/privacy-client';

const liveLogger = logger.scope('LiveData');

// Update interval in milliseconds (5 seconds)
const UPDATE_INTERVAL_MS = 5000;
const FULL_REFRESH_MS = 5 * 60_000;
type PortfolioTick = Pick<PriceUpdate, 'ltp' | 'previousClose' | 'iep'> & { volume?: number };

// Re-export for component use
export type PnLHistoryPoint = IntradayPnLPoint;

export interface ConnectionError {
  type: 'token' | 'stream' | 'network' | 'unknown';
  message: string;
  timestamp: Date;
}

export interface PrivacyContextType {
  privacyMode: boolean;
  togglePrivacy: () => Promise<void> | void;
  pinModalOpen: boolean;
  closePinModal: () => void;
  unlockPrivacy: (pin: string) => Promise<void>;
  privacyToast: { open: boolean; message: string; severity: 'success' | 'error' | 'info' };
  closePrivacyToast: () => void;
}

export interface LiveBootstrap {
  bootstrapData?: LiveDashboardData | null;
  tokenValid?: boolean;
  initialIndices?: Promise<LiveDashboardData['indices']>;
  initialHistory?: Promise<IntradayPnLPoint[]>;
}

interface LiveDataContextType extends PrivacyContextType {
  data: LiveDashboardData | null;
  loading: boolean;
  lastRefreshed: Date | null;
  refresh: () => Promise<void>;
  refreshPrices: () => Promise<void>;
  initialize: (options?: LiveBootstrap) => (() => void) | undefined;
  hasAnimatedInitial: boolean;
  setHasAnimatedInitial: (val: boolean) => void;
  showDynamicTitle: boolean;
  setShowDynamicTitle: (val: boolean) => void;
  // Streaming status
  streamStatus: StreamStatus;
  isStreaming: boolean;
  streamingEnabled: boolean;
  setStreamingEnabled: (val: boolean) => void;
  // Error handling
  connectionError: ConnectionError | null;
  clearConnectionError: () => void;
  // Intraday P/L history
  pnlHistory: PnLHistoryPoint[];
  historyPending: boolean;
  // Shared WebSocket subscription
  subscribeToPrices: (callback: (updates: PriceUpdate[]) => void) => () => void;
  subscribeToInstruments: (instruments: {instrumentKey: string, symbol: string}[]) => void;
}

type ConnectionContextType = Pick<LiveDataContextType, 'connectionError' | 'clearConnectionError' | 'refresh'>;
const ConnectionContext = createContext<ConnectionContextType | undefined>(undefined);
const PrivacyContext = createContext<PrivacyContextType | undefined>(undefined);
const LiveDataContext = createContext<LiveDataContextType | undefined>(undefined);

export function LiveDataProvider({
  children,
  initialUnlockedUntil = 0,
}: {
  children: React.ReactNode;
  initialUnlockedUntil?: number;
}) {
  const [data, setData] = useState<LiveDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [hasAnimatedInitial, setHasAnimatedInitial] = useState(false);
  const [showDynamicTitle, setShowDynamicTitleState] = useState(true);
  const [streamingEnabled, setStreamingEnabledState] = useState(true);
  const [unlockedUntil, setUnlockedUntil] = useState(initialUnlockedUntil);
  const privacyMode = unlockedUntil === 0;
  const generation = useRef(0);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [privacyToast, setPrivacyToast] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({
    open: false,
    message: '',
    severity: 'info',
  });

  // Hydrate preferences from storage after mount to avoid SSR/client mismatch (React #418)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('showDynamicTitle');
      if (stored !== null) setShowDynamicTitleState(JSON.parse(stored));
    } catch {}
    try {
      const stored = localStorage.getItem('streamingEnabled');
      if (stored !== null) setStreamingEnabledState(JSON.parse(stored));
    } catch {}

    let active = true;
    const version = generation.current;
    // Verify/sync session status from HttpOnly cookie (keeps normal mode unlocked across refreshes).
    access('status')
      .then(({ expires }) => {
        if (active && version === generation.current) {
          setUnlockedUntil(expires > Date.now() ? expires : 0);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const hideValues = useCallback(() => {
    generation.current++;
    setUnlockedUntil(0);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === lockKey) hideValues();
    };
    const checkExpiry = () => {
      if (unlockedUntil && Date.now() >= unlockedUntil) hideValues();
    };
    const timer = unlockedUntil ? window.setTimeout(hideValues, Math.max(0, unlockedUntil - Date.now())) : undefined;
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', checkExpiry);
    document.addEventListener('visibilitychange', checkExpiry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', checkExpiry);
      document.removeEventListener('visibilitychange', checkExpiry);
    };
  }, [hideValues, unlockedUntil]);

  const [connectionError, setConnectionError] = useState<ConnectionError | null>(null);
  const [pnlHistory, setPnlHistory] = useState<PnLHistoryPoint[]>([]);
  const isFetchingBus = useRef(false);
  const pricePollPending = useRef(false);
  const lastFullRefresh = useRef(0);
  const snapshotVersion = useRef(0);
  const errorShownRef = useRef(false); // Prevent duplicate error toasts
  const [initialized, setInitialized] = useState(false);
  const historyLoaded = useRef(false);
  const [historyPending, setHistoryPending] = useState(false);
  const pathname = usePathname();
  const [chartCount, setChartCount] = useState(0);
  const [requested, setPortfolioRequested] = useState(false);
  const portfolioRequested = requested && (pathname === '/' || pathname === '/dashboard' || chartCount > 0);
  const initializedRef = useRef(false);
  const [hasTokenOverride, setHasTokenOverride] = useState<boolean | null>(null);

  // Batched update refs - accumulate updates and apply every UPDATE_INTERVAL_MS
  const pendingUpdatesRef = useRef<Map<string, PortfolioTick>>(new Map());
  const updateTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastBatchAppliedRef = useRef<number>(0);
  const lastPnLSaveRef = useRef<number>(0);
  // Throttle expensive derived computations (sort, sector calc) to once per 30s
  const lastExpensiveUpdateRef = useRef<number>(0);
  const EXPENSIVE_UPDATE_INTERVAL_MS = 30_000;

  // Shared subscribers for other components (like MarketOverview)
  const priceSubscribersRef = useRef<Set<(updates: PriceUpdate[]) => void>>(new Set());

  // Track if we're in market hours based on actual server-side market status
  // This is updated from the live data response to support special sessions (like Sunday budget)
  const [isMarketHours, setIsMarketHours] = useState(() => {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        weekday: 'short',
        hour12: false,
      }).formatToParts(new Date());
      const hour = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
      const wd = parts.find(p => p.type === 'weekday')?.value;
      const isWeekday = wd !== 'Sat' && wd !== 'Sun';
      return isWeekday && hour >= 9 && hour < 16;
    } catch {
      const now = new Date();
      const hour = now.getHours();
      const day = now.getDay();
      return day >= 1 && day <= 5 && hour >= 9 && hour < 16;
    }
  });

  const clearConnectionError = useCallback(() => {
    setConnectionError(null);
    errorShownRef.current = false;
  }, []);

  // Lazy initialize method - pages call this when they need live data
  const initialize = useCallback((options?: LiveBootstrap) => {
    if (!options) setChartCount(count => count + 1);
    if (!options || 'bootstrapData' in options) setPortfolioRequested(true);
    if (options?.tokenValid !== undefined) {
      setHasTokenOverride(options.tokenValid);
    }
    if (options?.bootstrapData) {
      // The provider outlives the page. Allow late chart data until a newer
      // snapshot replaces it, even if the user switches tabs in the app.
      const version = ++snapshotVersion.current;
      lastFullRefresh.current = Date.now();
      setData(options.bootstrapData);
      setLoading(false);
      setIsMarketHours(options.bootstrapData.marketStatus === 'OPEN' || options.bootstrapData.marketStatus === 'PRE_OPEN');
      const { bootstrapData, initialIndices, initialHistory } = options;
      historyLoaded.current = !!bootstrapData.pnlHistory;
      setPnlHistory(bootstrapData.pnlHistory ?? []);
      lastPnLSaveRef.current = 0;
      setHistoryPending(!!initialHistory && !bootstrapData.pnlHistory);
      if (initialHistory && !bootstrapData.pnlHistory) {
        void initialHistory.then(points => {
          if (version !== snapshotVersion.current || historyLoaded.current) return;
          historyLoaded.current = true;
          setPnlHistory(points);
          setHistoryPending(false);
        });
      }
      if (initialIndices) {
        void initialIndices.then(indices => {
          if (version !== snapshotVersion.current || !indices.length) return;
          setData(current => {
            if (!current) return current;
            // A newer socket tick may have arrived first.
            const missing = indices.filter(i => !current.indices.some(existing => existing.name === i.name));
            return missing.length ? { ...current, indices: [...current.indices, ...missing] } : current;
          });
        });
      }
    }
    if (!initializedRef.current) {
      initializedRef.current = true;
      setInitialized(true);
    }
    if (!options) return () => setChartCount(count => Math.max(0, count - 1));
  }, []);

  const setShowDynamicTitle = useCallback((val: boolean) => {
    setShowDynamicTitleState(val);
    localStorage.setItem('showDynamicTitle', JSON.stringify(val));
  }, []);

  const setStreamingEnabled = useCallback((val: boolean) => {
    setStreamingEnabledState(val);
    localStorage.setItem('streamingEnabled', JSON.stringify(val));
  }, []);

  const closePinModal = useCallback(() => {
    setPinModalOpen(false);
  }, []);

  const unlockPrivacy = useCallback(async (pin: string) => {
    const version = ++generation.current;
    const result = await access('pin', { pin });
    if (version !== generation.current) return;
    if (!Number.isFinite(result?.expires) || result.expires <= Date.now()) throw Error('Verification failed.');
    setUnlockedUntil(result.expires);
  }, []);

  const closePrivacyToast = useCallback(() => {
    setPrivacyToast(prev => ({ ...prev, open: false }));
  }, []);

  const togglePrivacy = useCallback(() => {
    if (privacyMode) {
      generation.current++;
      setPinModalOpen(true);
      return;
    }
    hideValues();
    try { localStorage.setItem(lockKey, String(Date.now())); } catch {}
    void access('lock').catch(() => {
      setPrivacyToast({ open: true, severity: 'error', message: 'Values hidden. Could not end the server session.' });
    });
  }, [privacyMode, hideValues]);

  // Global keyboard shortcut: Cmd+I (Mac) / Ctrl+I (Windows/Linux) to toggle privacy mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        // Do not intercept when user is typing in form fields
        const target = e.target as HTMLElement | null;
        if (target) {
          const tagName = target.tagName;
          if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || target.isContentEditable) {
            return;
          }
        }
        e.preventDefault();
        togglePrivacy();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePrivacy]);

  // Append an in-memory P/L history point every minute during OPEN market hours
  // so IntradayPnLChart stays live without duplicating /api/cron/intraday-pnl DB writes.
  useEffect(() => {
    if (!data || (!data.dayGain && data.dayGain !== 0)) return;
    if (data.marketStatus !== 'OPEN' || historyPending) return;

    const now = Date.now();
    if (now - lastPnLSaveRef.current < 60000) return;
    lastPnLSaveRef.current = now;

    const nifty50Percent = data.indices.find(i => i.name === 'Nifty 50')?.percentChange ?? null;
    const n500m50Percent = data.indices.find(i => i.name === 'Nifty 500 Momentum 50')?.percentChange ?? null;
    const newPoint: PnLHistoryPoint = {
      time: new Date(now),
      pnl: data.dayGain,
      percent: data.dayGainPercent,
      nifty50Percent,
      n500m50Percent,
    };

    setPnlHistory(prev => {
      const last = prev[prev.length - 1];
      if (last && Math.floor(new Date(last.time).getTime() / 60000) === Math.floor(now / 60000)) {
        return [...prev.slice(0, -1), newPoint];
      }
      return [...prev, newPoint];
    });
  }, [data, historyPending]);

  // Apply batched updates to data
  const applyBatchedUpdates = useCallback(() => {
    const updates = pendingUpdatesRef.current;
    if (updates.size === 0) return;

    // Clear pending updates
    pendingUpdatesRef.current = new Map();
    const now = Date.now();
    lastBatchAppliedRef.current = now;
    // Only run expensive derived computations (sort, movers, sectors) every 30s
    const runExpensive = !document.hidden && now - lastExpensiveUpdateRef.current >= EXPENSIVE_UPDATE_INTERVAL_MS;
    if (runExpensive) lastExpensiveUpdateRef.current = now;

    const applyPrices = (currentData: LiveDashboardData | null) => {
      if (!currentData) return currentData;

      // The pending map was detached before scheduling this update.
      const updateMap = updates;

      // Update allHoldings with new prices
      let holdingsChanged = false;
      const updatedHoldings: LiveStockData[] = currentData.allHoldings.map(holding => {
        const update = updateMap.get(holding.symbol);
        if (!update) return holding;

        const ltp = update.ltp;
        
        // Guard against bad updates
        if (!ltp || ltp <= 0) return holding;
        const previousClose = update.previousClose > 0 ? update.previousClose : holding.previousClose || ltp;
        const volume = update.volume ?? holding.todayVolume;
        if (ltp === holding.currentPrice && previousClose === holding.previousClose && volume === holding.todayVolume &&
            (update.iep ?? holding.indicativePrice) === holding.indicativePrice) {
          return holding;
        }
        holdingsChanged = true;

        
        const dayChange = ltp - previousClose;
        const dayChangePercent = previousClose > 0 ? (dayChange / previousClose) * 100 : 0;
        
        const currentValue = holding.quantity * ltp;
        
        const originalInvested = holding.invested;
        
        const holdingTotalPnl = currentValue - originalInvested;
        const holdingTotalPnlPercent = originalInvested > 0 ? (holdingTotalPnl / originalInvested) * 100 : 0;
        const dayHigh = holding.dayHigh ? Math.max(holding.dayHigh, ltp) : ltp;
        const dayLow = holding.dayLow ? Math.min(holding.dayLow, ltp) : ltp;
        const recoveryFromLowPct = dayLow > 0 ? ((ltp - dayLow) / dayLow) * 100 : 0;
        const fallFromHighPct = dayHigh > 0 ? ((ltp - dayHigh) / dayHigh) * 100 : 0;
        const dayOpen = holding.dayOpen || previousClose;
        const changeFromOpenPct = dayOpen > 0 ? ((ltp - dayOpen) / dayOpen) * 100 : holding.changeFromOpenPct;
        const high52w = holding.high52w || 0;
        const dist52wHighPct = high52w > 0 ? ((ltp - high52w) / high52w) * 100 : holding.dist52wHighPct;
        const ath = holding.ath || 0;
        const distAthPct = ath > 0 ? ((ltp - ath) / ath) * 100 : holding.distAthPct;

        return {
          ...holding,
          currentPrice: ltp,
          todayVolume: volume,
          rvol: volume != null && holding.avgVolume1m ? volume / holding.avgVolume1m : holding.rvol,
          previousClose: previousClose,
          dayChange: dayChange,
          dayChangePercent: dayChangePercent,
          currentValue: currentValue,
          totalPnl: holdingTotalPnl,
          totalPnlPercent: holdingTotalPnlPercent,
          indicativePrice: update.iep ?? holding.indicativePrice,
          dayHigh,
          dayLow,
          recoveryFromLowPct,
          fallFromHighPct,
          changeFromOpenPct,
          dist52wHighPct,
          distAthPct,
        };
      });

      const updatedIndices = applyIndexTicks(currentData.indices, updateMap);
      const indicesChanged =
        updatedIndices.length !== currentData.indices.length ||
        updatedIndices.some((idx, i) => idx.currentPrice !== currentData.indices[i]?.currentPrice || idx.percentChange !== currentData.indices[i]?.percentChange);

      if (!holdingsChanged && !runExpensive) {
        return indicesChanged
          ? { ...currentData, indices: updatedIndices, lastUpdated: new Date(now).toISOString() }
          : currentData;
      }

      // Recalculate aggregates
      let totalEquity = 0;
      let totalPreviousEquity = 0;
      let totalInvested = 0;
      let advances = 0;
      let declines = 0;

      // Calculate breadth by category
      const breadthByCategory: BreadthByCategory = {
        large: { advances: 0, declines: 0 },
        mid: { advances: 0, declines: 0 },
        small: { advances: 0, declines: 0 },
        micro: { advances: 0, declines: 0 },
        nano: { advances: 0, declines: 0 },
      };

      for (const stock of updatedHoldings) {
        totalEquity += stock.currentValue;
        totalPreviousEquity += stock.quantity * stock.previousClose;
        totalInvested += stock.invested;
        if (stock.dayChange > 0) advances++;
        else if (stock.dayChange < 0) declines++;

        if (!stock.marketCapCategory) continue;
        const key = stock.marketCapCategory.toLowerCase() as 'large' | 'mid' | 'small' | 'micro' | 'nano';
        if (!(key in breadthByCategory)) continue;
        if (stock.dayChange > 0) {
          breadthByCategory[key].advances++;
        } else if (stock.dayChange < 0) {
          breadthByCategory[key].declines++;
        }
      }

      const dayGain = totalEquity - totalPreviousEquity;
      const dayGainPercent = totalPreviousEquity > 0 ? (dayGain / totalPreviousEquity) * 100 : 0;
      const totalPnl = totalEquity - totalInvested;
      const totalPnlPercent = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0;

      // Expensive: sort holdings + recompute movers + sectors — throttled to every 30s
      // Only execute if tab is visible to preserve CPU and battery in background
      let allHoldings = currentData.allHoldings;
      let topGainers = currentData.topGainers;
      let topLosers = currentData.topLosers;
      let sectorAllocations = currentData.sectorAllocations;

      if (runExpensive) {
        const sortedByPercent = [...updatedHoldings].sort((a, b) => b.dayChangePercent - a.dayChangePercent);
        allHoldings = sortedByPercent;
        topGainers = sortedByPercent.slice(0, 6);
        topLosers = sortedByPercent.slice(-6).reverse();

        const sectorGroups = new Map<string, { value: number; count: number; weightedChange: number }>();
        for (const holding of updatedHoldings) {
          const sector = holding.sector || 'Unknown';
          const existing = sectorGroups.get(sector) || { value: 0, count: 0, weightedChange: 0 };
          existing.value += holding.currentValue;
          existing.count += 1;
          existing.weightedChange += holding.currentValue * holding.dayChangePercent;
          sectorGroups.set(sector, existing);
        }
        const validTotalEquity = totalEquity || 1;
        sectorAllocations = Array.from(sectorGroups.entries()).map(([sector, sectorData]) => ({
          sector,
          value: sectorData.value,
          allocation: (sectorData.value / validTotalEquity) * 100,
          count: sectorData.count,
          dayChangePercent: sectorData.value > 0 ? sectorData.weightedChange / sectorData.value : 0,
        })).sort((a, b) => b.allocation - a.allocation);
      } else {
        // Still update allHoldings prices (unsorted) — movers order updates next expensive pass
        if (holdingsChanged) allHoldings = updatedHoldings;
      }

      return {
        ...currentData,
        totalEquity,
        totalInvested,
        totalPnl,
        totalPnlPercent,
        dayGain,
        dayGainPercent,
        advances,
        declines,
        breadthByCategory,
        allHoldings,
        topGainers,
        topLosers,
        sectorAllocations,
        indices: indicesChanged ? updatedIndices : currentData.indices,
        lastUpdated: new Date(now).toISOString(),
      };
    };

    startTransition(() => {
      setData(applyPrices);
      setLastRefreshed(new Date(now));
    });
  }, []);

  // The same socket can carry thousands of market constituents. Only batch
  // portfolio symbols and index keys here. Subscribers still receive every tick.
  const portfolioSymbols = useRef(new Set<string>());
  useEffect(() => {
    // The socket subscribes to these even when the initial REST response omits them.
    const keys = new Set<string>(Object.values(INDEX_KEYS));
    for (const key of Object.values(INDEX_KEYS)) keys.add(key.split('|')[1]);
    for (const stock of data?.allHoldings ?? []) keys.add(stock.symbol);
    portfolioSymbols.current = keys;
  }, [data?.allHoldings]);

  const handlePriceUpdate = useCallback((updates: PriceUpdate[]) => {
    // Accumulate updates in the pending map (latest update wins for each symbol)
    for (const update of updates) {
      const keys = portfolioSymbols.current;
      if (!keys.has(update.symbol) && !keys.has(update.instrumentKey) && !keys.has(update.symbol.toLowerCase())) continue;
      pendingUpdatesRef.current.set(update.symbol, update);
      if (update.instrumentKey) {
        pendingUpdatesRef.current.set(update.instrumentKey, update);
      }
    }
    
    // Schedule batch application if not already scheduled
    const now = Date.now();
    const timeSinceLastBatch = now - lastBatchAppliedRef.current;
    
    if (pendingUpdatesRef.current.size && !updateTimerRef.current) {
      // Calculate when to apply: either immediately if enough time passed, or schedule for later
      const delay = timeSinceLastBatch >= UPDATE_INTERVAL_MS ? 0 : UPDATE_INTERVAL_MS - timeSinceLastBatch;
      
      updateTimerRef.current = setTimeout(() => {
        updateTimerRef.current = null;
        applyBatchedUpdates();
      }, delay);
    }
    
    // Also notify any registered external subscribers immediately (or let them batch themselves)
    priceSubscribersRef.current.forEach(callback => {
      try {
        callback(updates);
      } catch (err) {
        liveLogger.error('Error in price subscriber:', err);
      }
    });
  }, [applyBatchedUpdates]);
  
  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (updateTimerRef.current) {
        clearTimeout(updateTimerRef.current);
      }
    };
  }, []);

  // Handle stream status changes
  const handleStreamStatusChange = useCallback((status: StreamStatus) => {
    liveLogger.info('Stream status:', status);
    
    // Clear error when connected
    if (status === 'connected') {
      setConnectionError(null);
      errorShownRef.current = false;
    }
  }, []);

  // Handle stream errors
  const handleStreamError = useCallback((errorMsg: string) => {
    // Don't log 403 errors repeatedly - they're expected when market is closed or token issues
    const is403Error = errorMsg.includes('403');
    if (!is403Error) {
      liveLogger.error('Stream error:', errorMsg);
    }
    
    // Only show error once per session to avoid spam
    if (!errorShownRef.current) {
      errorShownRef.current = true;
      
      // Detect error type
      let errorType: ConnectionError['type'] = 'unknown';
      if (errorMsg.toLowerCase().includes('token') || errorMsg.toLowerCase().includes('401')) {
        errorType = 'token';
      } else if (errorMsg.toLowerCase().includes('network') || errorMsg.toLowerCase().includes('fetch')) {
        errorType = 'network';
      } else if (is403Error) {
        // 403 errors are often temporary - don't show as critical error
        errorType = 'stream';
      } else {
        errorType = 'stream';
      }
      
      // For 403 errors, use a friendlier message
      const displayMessage = is403Error 
        ? 'Live streaming unavailable. Using polling for updates.'
        : errorMsg;
      
      setConnectionError({
        type: errorType,
        message: displayMessage,
        timestamp: new Date(),
      });
    }
  }, []);

  // Use Upstox stream hook for direct WebSocket connection (kept active in background tabs for live title updates)
  const hasToken = hasTokenOverride !== null ? hasTokenOverride : !!data?.tokenStatus?.hasToken;
  const { status: streamStatus, subscribeToInstruments } = useUpstoxStream({
    enabled: streamingEnabled && isMarketHours && hasToken &&
      (portfolioRequested || pathname === '/market' || pathname === '/settings'),
    onPriceUpdate: handlePriceUpdate,
    onStatusChange: handleStreamStatusChange,
    onError: handleStreamError,
  });

  const isStreaming = streamStatus === 'connected';

  const refresh = useCallback(async () => {
    if (isFetchingBus.current) return;
    
    isFetchingBus.current = true;
    try {
      const version = snapshotVersion.current;
      const result = await getLiveDashboardData(!historyLoaded.current);
      if (version !== snapshotVersion.current) return;
      snapshotVersion.current++;
      if (result.pnlHistory) {
        historyLoaded.current = true;
        setPnlHistory(result.pnlHistory);
        setHistoryPending(false);
      }
      lastFullRefresh.current = Date.now();
      setData(result);
      setLastRefreshed(new Date());
      
      // Update market hours based on actual server response
      // This ensures streaming works during PRE_OPEN and special sessions (like Sunday budget day)
      setIsMarketHours(result.marketStatus === 'OPEN' || result.marketStatus === 'PRE_OPEN');
      
      // Check token status from the result
      if (result.tokenStatus && !result.tokenStatus.hasToken && !errorShownRef.current) {
        errorShownRef.current = true;
        setConnectionError({
          type: 'token',
          message: result.tokenStatus.message || 'No valid Upstox token. Please login to connect.',
          timestamp: new Date(),
        });
      } else if (result.tokenStatus?.hasToken) {
        // Clear error if token is now valid
        setConnectionError(null);
        errorShownRef.current = false;
      }
    } catch (error) {
      liveLogger.error('Failed to fetch live data:', error);
      
      // Show error toast for fetch failures
      if (!errorShownRef.current) {
        errorShownRef.current = true;
        const errorMessage = error instanceof Error ? error.message : 'Failed to fetch data';
        
        let errorType: ConnectionError['type'] = 'network';
        if (errorMessage.toLowerCase().includes('token')) {
          errorType = 'token';
        }
        
        setConnectionError({
          type: errorType,
          message: errorMessage,
          timestamp: new Date(),
        });
      }
    } finally {
      setLoading(false);
      isFetchingBus.current = false;
    }
  }, []);

  // Tab visibility: pause polling when hidden, refresh immediately when returning
  useEffect(() => {
    const handleVisibilityChange = () => {
      const visible = typeof document !== 'undefined' && document.visibilityState !== 'hidden';
      if (visible && portfolioRequested) {
        liveLogger.info('Tab visible again — refreshing live data');
        refresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [refresh, portfolioRequested]);

  const hasPortfolioData = !!data;

  // Ref to track market status without causing effect re-runs
  const marketStatusRef = useRef(data?.marketStatus);
  useEffect(() => {
    marketStatusRef.current = data?.marketStatus;
  }, [data?.marketStatus]);

  const refreshPrices = useCallback(async () => {
    if (isFetchingBus.current || pricePollPending.current) return;
    if (marketStatusRef.current !== 'OPEN' || Date.now() - lastFullRefresh.current >= FULL_REFRESH_MS) {
      return refresh();
    }
    pricePollPending.current = true;
    const started = Date.now();
    try {
      const ticks = await getLivePriceUpdates();
      // Don't replay a stale poll over a newer snapshot or socket batch.
      if (isFetchingBus.current || lastFullRefresh.current >= started || lastBatchAppliedRef.current >= started) return;
      if (!ticks) return refresh();
      for (const tick of ticks) {
        if (!pendingUpdatesRef.current.has(tick.symbol)) pendingUpdatesRef.current.set(tick.symbol, tick);
      }
      applyBatchedUpdates();
    } catch (error) {
      liveLogger.warn('Price poll failed, retaining the last available prices', error);
    } finally {
      pricePollPending.current = false;
    }
  }, [refresh, applyBatchedUpdates]);

  useEffect(() => {
    // Only start fetching/polling after a page calls initialize()
    if (!initialized) return;

    // Skip portfolio fetch/polling if in market-only mode (tokenValid override without portfolio data)
    if (!portfolioRequested) return;

    // Initial fetch only if not already provided via SSR bootstrapData
    if (!hasPortfolioData) {
      refresh();
    }

    // Polling logic - only poll when NOT streaming
    // When streaming is active, we only do a full refresh every 5 minutes for indices/sector data
    const getMsUntilNextSync = () => {
      const now = new Date();
      const seconds = now.getSeconds();
      const ms = now.getMilliseconds();
      const targetSeconds = seconds < 30 ? 30 : 60;
      return ((targetSeconds - seconds) * 1000) - ms;
    };

    // Active during regular trading session, pre-open discovery, or market hours
    const isMarketCurrentlyActive = () =>
      marketStatusRef.current === 'OPEN' ||
      marketStatusRef.current === 'PRE_OPEN' ||
      isMarketOpen() ||
      isPreOpenSession();

    let timeoutId: NodeJS.Timeout;
    let intervalId: NodeJS.Timeout;

    const scheduleSync = () => {
      const msUntilNext = getMsUntilNextSync();

      timeoutId = setTimeout(() => {
        const checkAndPoll = () => {
          if (document.visibilityState !== 'hidden' && isMarketCurrentlyActive()) void refreshPrices();
        };

        checkAndPoll();

        intervalId = setInterval(() => {
          checkAndPoll();
        }, 10000);
      }, msUntilNext);
    };

    if (!isStreaming) scheduleSync();

    // Also set up a less frequent refresh for indices even when streaming
    let indicesIntervalId: NodeJS.Timeout | null = null;
    if (isStreaming) {
      indicesIntervalId = setInterval(() => {
        if (document.visibilityState !== 'hidden' && isMarketCurrentlyActive()) {
          refresh();
        }
      }, FULL_REFRESH_MS);
    }

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
      if (indicesIntervalId) clearInterval(indicesIntervalId);
    };
  }, [refresh, refreshPrices, isStreaming, initialized, portfolioRequested, hasPortfolioData]);

  // Session transition monitor: triggers refresh when transitioning between PRE_OPEN and OPEN
  useEffect(() => {
    if (!initialized) return;

    let prevActiveState = isMarketOpen() ? 'OPEN' : isPreOpenSession() ? 'PRE_OPEN' : 'CLOSED';

    const checkTransition = () => {
      const currentActiveState = isMarketOpen() ? 'OPEN' : isPreOpenSession() ? 'PRE_OPEN' : 'CLOSED';
      if (currentActiveState !== prevActiveState) {
        liveLogger.info(`[LiveContext] Session transition detected: ${prevActiveState} -> ${currentActiveState}`);
        prevActiveState = currentActiveState;
        setIsMarketHours(currentActiveState === 'OPEN' || currentActiveState === 'PRE_OPEN');
        if (portfolioRequested) refresh();
      }
    };

    const timer = setInterval(checkTransition, 3000);
    return () => clearInterval(timer);
  }, [initialized, refresh, portfolioRequested]);

  const subscribeToPrices = useCallback((callback: (updates: PriceUpdate[]) => void) => {
    priceSubscribersRef.current.add(callback);
    return () => {
      priceSubscribersRef.current.delete(callback);
    };
  }, []);

  const connectionValue = useMemo(() => ({
    connectionError, clearConnectionError, refresh,
  }), [connectionError, clearConnectionError, refresh]);

  const privacyValue = useMemo<PrivacyContextType>(() => ({
    privacyMode,
    togglePrivacy,
    pinModalOpen,
    closePinModal,
    unlockPrivacy,
    privacyToast,
    closePrivacyToast,
  }), [privacyMode, togglePrivacy, pinModalOpen, closePinModal, unlockPrivacy, privacyToast, closePrivacyToast]);

  const liveContextValue = useMemo<LiveDataContextType>(() => ({
    data,
    loading,
    lastRefreshed,
    refresh,
    refreshPrices,
    initialize,
    hasAnimatedInitial,
    setHasAnimatedInitial,
    showDynamicTitle,
    setShowDynamicTitle,
    streamStatus,
    isStreaming,
    streamingEnabled,
    setStreamingEnabled,
    privacyMode,
    togglePrivacy,
    pinModalOpen,
    closePinModal,
    unlockPrivacy,
    privacyToast,
    closePrivacyToast,
    connectionError,
    clearConnectionError,
    pnlHistory,
    historyPending,
    subscribeToPrices,
    subscribeToInstruments,
  }), [
    data,
    loading,
    lastRefreshed,
    refresh,
    refreshPrices,
    initialize,
    hasAnimatedInitial,
    showDynamicTitle,
    setShowDynamicTitle,
    streamStatus,
    isStreaming,
    streamingEnabled,
    setStreamingEnabled,
    privacyMode,
    togglePrivacy,
    pinModalOpen,
    closePinModal,
    unlockPrivacy,
    privacyToast,
    closePrivacyToast,
    connectionError,
    clearConnectionError,
    pnlHistory,
    historyPending,
    subscribeToPrices,
    subscribeToInstruments,
  ]);

  return (
    <PrivacyContext.Provider value={privacyValue}>
      <LiveDataContext.Provider value={liveContextValue}>
        <ConnectionContext.Provider value={connectionValue}>{children}</ConnectionContext.Provider>
      </LiveDataContext.Provider>
    </PrivacyContext.Provider>
  );
}

export function useLiveConnection() {
  const context = useContext(ConnectionContext);
  if (!context) throw new Error('useLiveConnection must be used within a LiveDataProvider');
  return context;
}

export function usePrivacy() {
  const context = useContext(PrivacyContext);
  if (context === undefined) {
    throw new Error('usePrivacy must be used within a LiveDataProvider');
  }
  return context;
}

export function useLiveData() {
  const context = useContext(LiveDataContext);
  if (context === undefined) {
    throw new Error('useLiveData must be used within a LiveDataProvider');
  }
  return context;
}
