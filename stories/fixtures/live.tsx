import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import type { LiveDashboardData, LiveStockData } from '@/app/actions/live';

const session = '2025-02-03T09:15:00+05:30';
const holdings: LiveStockData[] = Array.from({ length: 12 }, (_, i) => {
  const dayChange = i % 2 ? -(i + 1) : i + 1;
  const previousClose = 500 + 20 * i;
  const currentPrice = previousClose + dayChange;
  return {
    symbol: i === 0 ? 'LONGTESTSYMBOL' : `DEMO${i}`, quantity: 100,
    previousClose, currentPrice, dayChange, dayChangePercent: 100 * dayChange / previousClose,
    invested: previousClose * 100, currentValue: currentPrice * 100,
    totalPnl: dayChange * 100, totalPnlPercent: 100 * dayChange / previousClose,
  };
});
const points = Array.from({ length: 40 }, (_, i) => ({
  time: new Date(Date.parse(session) + i * 60_000),
  pnl: Math.round(3560 * Math.sin(i / 6)), percent: Math.sin(i / 6) / 2,
  nifty50Percent: Math.cos(i / 4) / 6, n500m50Percent: i / 100,
}));
const split = { advances: 1, declines: 1 };
const data: LiveDashboardData = {
  totalEquity: 12345678, totalInvested: 10000000, totalPnl: 2345678, totalPnlPercent: 23.45678,
  dayGain: 123456, dayGainPercent: 1.01, advances: 6, declines: 6,
  allHoldings: holdings, topGainers: holdings.filter(h => h.dayChange > 0).reverse(),
  topLosers: holdings.filter(h => h.dayChange < 0).reverse(),
  breadthByCategory: { large: { advances: 2, declines: 2 }, mid: split, small: split, micro: split, nano: split },
  marketStatus: 'OPEN', dataDate: session, lastUpdated: session, sectorAllocations: [],
  indices: [{ symbol: 'NIFTY', name: 'Nifty 50', currentPrice: 24123, percentChange: -0.31 }],
};

export type Scenario = 'open' | 'preopen' | 'closed' | 'locked' | 'offline';
export const ScenarioContext = createContext<Scenario>('open');
const initialize = () => {};
export function useLiveData() {
  const scenario = useContext(ScenarioContext);
  const [hasAnimatedInitial, setHasAnimatedInitial] = useState(false);
  const [negative, setNegative] = useState(false);
  const [masked, setMasked] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    const lock = () => { generation.current++; setMasked(true); };
    window.addEventListener('fixture-lock', lock);
    return () => window.removeEventListener('fixture-lock', lock);
  }, []);
  const beginSnapshot = useCallback(() => {
    const version = generation.current;
    return () => version === generation.current;
  }, []);
  return {
    data: scenario === 'offline' ? null : {
      ...data, marketStatus: scenario === 'closed' ? 'CLOSED' : scenario === 'preopen' ? 'PRE_OPEN' : 'OPEN',
      ...(negative && { dayGain: -98765, dayGainPercent: -0.8 }),
    },
    initialize, loading: false, lastRefreshed: points[points.length - 1].time,
    refresh: () => setNegative(current => !current),
    beginSnapshot, hasAnimatedInitial, setHasAnimatedInitial, privacyMode: scenario === 'locked' || masked,
    togglePrivacy: () => setMasked(current => !current), isBiometricConfigured: false,
    pnlHistory: scenario === 'preopen' ? [] : points,
    connectionError: scenario === 'offline' ? { message: 'Offline fixture' } : null,
  };
}

export async function getNSEAdvanceDecline() {
  return { advances: 1438, declines: 965 };
}

export async function getIntradayMarketBreadth() {
  return { points: points.map(point => ({ advances: Math.round(1300 + point.percent * 500), declines: 965 })) };
}

export async function loadSparklines(symbols: string) {
  return Object.fromEntries(symbols.split(',').map(symbol => [symbol, points.map(p => 100 + p.percent)]));
}
