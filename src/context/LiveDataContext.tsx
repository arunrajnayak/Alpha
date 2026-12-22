'use client';

import { usePathname } from 'next/navigation';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, startTransition } from 'react';
import { getLiveDashboardData, LiveDashboardData, LiveStockData, BreadthByCategory, saveIntradayPnL, IntradayPnLPoint } from '@/app/actions/live';
import { useUpstoxStream, PriceUpdate, StreamStatus } from '@/hooks/useUpstoxStream';
import { isMarketOpen, isPreOpenSession } from '@/lib/market-status-utils';
import { logger } from '@/lib/logger';
import {
  isDesktopDevice,
  isBiometricSupported,
  isBiometricEnrolled,
  isBiometricRequirementEnabled,
  isTabSessionVerified,
  setTabSessionVerified,
  getStoredTabPrivacyMode,
  setStoredTabPrivacyMode,
  registerBiometric,
  verifyBiometric,
  type BiometricResult,
} from '@/lib/biometrics';

const liveLogger = logger.scope('LiveData');

// Update interval in milliseconds (5 seconds)
const UPDATE_INTERVAL_MS = 5000;

// Re-export for component use
export type PnLHistoryPoint = IntradayPnLPoint;

export interface ConnectionError {
  type: 'token' | 'stream' | 'network' | 'unknown';
  message: string;
  timestamp: Date;
}

interface LiveDataContextType {
  data: LiveDashboardData | null;
  prevData: LiveDashboardData | null;
  loading: boolean;
  lastRefreshed: Date | null;
  refresh: () => Promise<void>;
  initialize: (options?: { bootstrapData?: LiveDashboardData | null; tokenValid?: boolean }) => (() => void) | undefined;
  hasAnimatedInitial: boolean;
  setHasAnimatedInitial: (val: boolean) => void;
  showDynamicTitle: boolean;
  setShowDynamicTitle: (val: boolean) => void;
  // Streaming status
  streamStatus: StreamStatus;
  isStreaming: boolean;
  streamingEnabled: boolean;
  setStreamingEnabled: (val: boolean) => void;
  // Privacy mode & Biometrics
  privacyMode: boolean;
  togglePrivacy: () => Promise<void> | void;
  biometricModalOpen: boolean;
  closeBiometricModal: () => void;
  handleRegisterBiometric: () => Promise<BiometricResult>;
  handleUnlockWithoutBiometric: () => void;
  isBiometricAvailable: boolean;
  isBiometricConfigured: boolean;
  biometricToast: { open: boolean; message: string; severity: 'success' | 'error' | 'info' };
  closeBiometricToast: () => void;
  // Error handling
  connectionError: ConnectionError | null;
  clearConnectionError: () => void;
  // Intraday P/L history
  pnlHistory: PnLHistoryPoint[];
  // Shared WebSocket subscription
  subscribeToPrices: (callback: (updates: PriceUpdate[]) => void) => () => void;
  subscribeToInstruments: (instruments: {instrumentKey: string, symbol: string}[]) => void;
}

const LiveDataContext = createContext<LiveDataContextType | undefined>(undefined);

export function LiveDataProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<LiveDashboardData | null>(null);
  const [prevData, setPrevData] = useState<LiveDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [hasAnimatedInitial, setHasAnimatedInitial] = useState(false);
  const [showDynamicTitle, setShowDynamicTitleState] = useState(true);
  const [streamingEnabled, setStreamingEnabledState] = useState(true);
  const [privacyMode, setPrivacyModeState] = useState(true);
  const [biometricModalOpen, setBiometricModalOpen] = useState(false);
  const [isBiometricAvailable, setIsBiometricAvailable] = useState(false);
  const [isBiometricConfigured, setIsBiometricConfigured] = useState(false);
  const [biometricToast, setBiometricToast] = useState<{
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

    // Tab-scoped Privacy Mode:
    // When refreshing the same tab, restore tab's prior privacy state from sessionStorage.
    // When opening in a new tab / fresh session, sessionStorage is empty -> always starts in privacyMode = true.
    const tabPrivacy = getStoredTabPrivacyMode();
    if (tabPrivacy !== null) {
      setPrivacyModeState(tabPrivacy);
    } else {
      setPrivacyModeState(true);
      setStoredTabPrivacyMode(true);
    }

    // Check platform biometric support on desktop devices
    if (isDesktopDevice()) {
      isBiometricSupported().then(supported => {
        setIsBiometricAvailable(supported);
        setIsBiometricConfigured(isBiometricEnrolled());
      });
    }
  }, []);

  const [connectionError, setConnectionError] = useState<ConnectionError | null>(null);
  const [pnlHistory, setPnlHistory] = useState<PnLHistoryPoint[]>([]);
  const isFetchingBus = useRef(false);
  const errorShownRef = useRef(false); // Prevent duplicate error toasts
  const [initialized, setInitialized] = useState(false);
  const historyLoaded = useRef(false);
  const pathname = usePathname();
  const [chartCount, setChartCount] = useState(0);
  const [requested, setPortfolioRequested] = useState(false);
  const portfolioRequested = requested && (pathname === '/' || pathname === '/dashboard' || chartCount > 0);
  const initializedRef = useRef(false);
  const [hasTokenOverride, setHasTokenOverride] = useState<boolean | null>(null);

  // Batched update refs - accumulate updates and apply every UPDATE_INTERVAL_MS
  const pendingUpdatesRef = useRef<Map<string, PriceUpdate>>(new Map());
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
  const initialize = useCallback((options?: { bootstrapData?: LiveDashboardData | null; tokenValid?: boolean }) => {
    if (!options) setChartCount(count => count + 1);
    if (!options || 'bootstrapData' in options) setPortfolioRequested(true);
    if (options?.tokenValid !== undefined) {
      setHasTokenOverride(options.tokenValid);
    }
    if (options?.bootstrapData) {
      setData(options.bootstrapData);
      setLoading(false);
      setIsMarketHours(options.bootstrapData.marketStatus === 'OPEN' || options.bootstrapData.marketStatus === 'PRE_OPEN');
      if (options.bootstrapData.pnlHistory) {
        historyLoaded.current = true;
        setPnlHistory(options.bootstrapData.pnlHistory);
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

  const closeBiometricModal = useCallback(() => {
    setBiometricModalOpen(false);
  }, []);

  const handleRegisterBiometric = useCallback(async (): Promise<BiometricResult> => {
    const result = await registerBiometric();
    if (result.success) {
      setIsBiometricConfigured(true);
      setBiometricModalOpen(false);
      setPrivacyModeState(false);
      setStoredTabPrivacyMode(false);
      setBiometricToast({
        open: true,
        message: 'Fingerprint registered. Privacy mode turned off.',
        severity: 'success',
      });
    }
    return result;
  }, []);

  const handleUnlockWithoutBiometric = useCallback(() => {
    setTabSessionVerified(true);
    setBiometricModalOpen(false);
    setPrivacyModeState(false);
    setStoredTabPrivacyMode(false);
  }, []);

  const closeBiometricToast = useCallback(() => {
    setBiometricToast(prev => ({ ...prev, open: false }));
  }, []);

  const togglePrivacy = useCallback(async () => {
    // If currently OFF (false), turning ON (true) is always instant (no auth required)
    if (!privacyMode) {
      setPrivacyModeState(true);
      setStoredTabPrivacyMode(true);
      return;
    }

    // If currently ON (true), turning OFF (false):
    // 1. Mobile devices: direct toggle
    if (!isDesktopDevice()) {
      setPrivacyModeState(false);
      setStoredTabPrivacyMode(false);
      return;
    }

    // 2. Desktop: If this tab session was already verified, do not ask for fingerprint again
    if (isTabSessionVerified()) {
      setPrivacyModeState(false);
      setStoredTabPrivacyMode(false);
      return;
    }

    // 3. Desktop: If biometric is registered and required
    const enrolled = isBiometricEnrolled();
    const requirementEnabled = isBiometricRequirementEnabled();

    if (enrolled && requirementEnabled) {
      const result = await verifyBiometric();
      if (result.success) {
        setPrivacyModeState(false);
        setStoredTabPrivacyMode(false);
        setBiometricToast({
          open: true,
          message: 'Fingerprint verified. Privacy mode turned off.',
          severity: 'success',
        });
      } else if (!result.cancelled) {
        setBiometricToast({
          open: true,
          message: result.error || 'Fingerprint verification failed.',
          severity: 'error',
        });
      }
      return;
    }

    // 4. Desktop: Biometric hardware supported but not yet enrolled
    const supported = await isBiometricSupported();
    if (supported && !enrolled) {
      setBiometricModalOpen(true);
      return;
    }

    // 5. Desktop without biometric hardware or biometric requirement disabled: direct unlock
    setTabSessionVerified(true);
    setPrivacyModeState(false);
    setStoredTabPrivacyMode(false);
  }, [privacyMode]);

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

  // Monitor data changes to save P/L history periodically (throttled to 1 minute)
  useEffect(() => {
    if (!data || (!data.dayGain && data.dayGain !== 0)) return;

    const now = Date.now();
    // Only save if enough time passed since last save
    if (now - lastPnLSaveRef.current >= 60000) {
      // Use server-provided market status for reliability (handles special sessions/holidays)
      const isMarketOpen = data.marketStatus === 'OPEN';
      
      if (isMarketOpen) {
        lastPnLSaveRef.current = now;
        
        const currentPnl = data.dayGain;
        const currentPercent = data.dayGainPercent;

        // Extract benchmark index % changes to co-store with each snapshot
        const nifty50Percent = data.indices.find(i => i.name === 'Nifty 50')?.percentChange ?? null;
        const n500m50Percent = data.indices.find(i => i.name === 'Nifty 500 Momentum 50')?.percentChange ?? null;
        
        saveIntradayPnL(currentPnl, currentPercent, nifty50Percent, n500m50Percent)
          .then(() => {
            const newPoint: PnLHistoryPoint = {
              time: new Date(),
              pnl: currentPnl,
              percent: currentPercent,
              nifty50Percent,
              n500m50Percent,
            };
            setPnlHistory(prev => [...prev, newPoint]);
          })
          .catch(err => liveLogger.error('Failed to save P/L:', err));
      }
    }
  }, [data]);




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
      const updatedHoldings: LiveStockData[] = currentData.allHoldings.map(holding => {
        const update = updateMap.get(holding.symbol);
        if (!update) return holding;

        const ltp = update.ltp;
        
        // Guard against bad updates
        if (!ltp || ltp <= 0) return holding;

        const previousClose = holding.previousClose || ltp;
        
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

      // Update indices with new prices from stream
      // Build a lowercase lookup map for case-insensitive matching
      const updateMapLower = new Map<string, PriceUpdate>();
      for (const [, update] of updateMap) {
        updateMapLower.set(update.symbol.toLowerCase(), update);
      }
      
      const updatedIndices = currentData.indices.map(index => {
        // Try exact match first, then case-insensitive match
        let update = updateMap.get(index.name) || updateMap.get(index.symbol);
        
        if (!update) {
          // Try case-insensitive match on name
          update = updateMapLower.get(index.name.toLowerCase());
        }
        
        if (!update) {
          // Try to extract name from symbol (instrument key) and match
          // index.symbol might be "NSE_INDEX|Nifty 50"
          const parts = index.symbol.split('|');
          if (parts[1]) {
            update = updateMap.get(parts[1]) || updateMapLower.get(parts[1].toLowerCase());
          }
        }
        
        if (!update) return index;

        const ltp = update.ltp;
        if (!ltp || ltp <= 0) return index;

        const previousClose = update.previousClose || index.currentPrice;
        const change = ltp - previousClose;
        const percentChange = previousClose > 0 ? (change / previousClose) * 100 : 0;

        return {
          ...index,
          currentPrice: ltp,
          percentChange: percentChange,
        };
      });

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
        allHoldings = updatedHoldings;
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
        indices: updatedIndices,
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
    const keys = new Set<string>();
    for (const stock of data?.allHoldings ?? []) keys.add(stock.symbol);
    for (const index of data?.indices ?? []) {
      keys.add(index.name);
      keys.add(index.symbol);
      keys.add(index.name.toLowerCase());
      const shortName = index.symbol.split('|')[1];
      if (shortName) keys.add(shortName.toLowerCase());
    }
    portfolioSymbols.current = keys;
  }, [data?.allHoldings, data?.indices]);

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
      const result = await getLiveDashboardData(!historyLoaded.current);
      if (result.pnlHistory) {
        historyLoaded.current = true;
        setPnlHistory(result.pnlHistory);
      }
      setData(current => {
        if (current) setPrevData(current);
        return result;
      });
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
          if (document.visibilityState !== 'hidden' && isMarketCurrentlyActive()) refresh();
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
      }, 300000); // Every 5 minutes
    }

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
      if (indicesIntervalId) clearInterval(indicesIntervalId);
    };
  }, [refresh, isStreaming, initialized, portfolioRequested, hasPortfolioData]);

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

  return (
    <LiveDataContext.Provider value={{
      data,
      prevData,
      loading,
      lastRefreshed,
      refresh,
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
      biometricModalOpen,
      closeBiometricModal,
      handleRegisterBiometric,
      handleUnlockWithoutBiometric,
      isBiometricAvailable,
      isBiometricConfigured,
      biometricToast,
      closeBiometricToast,
      connectionError,
      clearConnectionError,
      pnlHistory,
      subscribeToPrices,
      subscribeToInstruments,
    }}>
      {children}
    </LiveDataContext.Provider>
  );
}

export function useLiveData() {
  const context = useContext(LiveDataContext);
  if (context === undefined) {
    throw new Error('useLiveData must be used within a LiveDataProvider');
  }
  return context;
}
