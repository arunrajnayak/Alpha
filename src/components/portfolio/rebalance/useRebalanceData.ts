import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getBrokerCashMetricsAction } from '@/app/actions/portfolio-sync';
import { getRebalanceQuotes } from '@/app/actions/stocks';
import { getRebalancePreflightAction } from '@/app/actions/zerodha-orders';
import { useLiveData } from '@/context/LiveDataContext';
import { isMarketActive, isPreOpenSession } from '@/lib/market-status-utils';
import type { RebalanceOrderItem } from '@/lib/types';
import type { PriceUpdate } from '@/hooks/useUpstoxStream';

export function useBrokerFunds(active: boolean) {
  return useQuery({
    queryKey: ['broker', 'equity-funds'],
    queryFn: () => getBrokerCashMetricsAction(),
    refetchInterval: active ? 60_000 : false, staleTime: 0,
    refetchOnWindowFocus: true, refetchOnReconnect: true, retry: false, gcTime: 0,
  });
}

export function useOrderCheck(orders: RebalanceOrderItem[]) {
  const [ready, setReady] = useState<RebalanceOrderItem[]>([]);
  useEffect(() => {
    const id = setTimeout(() => setReady(orders), 350);
    return () => clearTimeout(id);
  }, [orders]);
  return useQuery({
    queryKey: ['rebalance', 'check', orders],
    queryFn: async () => {
      const result = await getRebalancePreflightAction(orders);
      if (!result.success) throw Error(result.error);
      return result.data;
    },
    enabled: orders.length > 0 && ready === orders,
    retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: true, refetchOnReconnect: true,
  });
}

type Quote = Awaited<ReturnType<typeof getRebalanceQuotes>>[number] & {
  checked: number;
  stale: boolean;
  movement?: number;
};

export function useRebalancePrices(symbols: string[], reviewing: boolean) {
  const { initialize, subscribeToPrices, subscribeToInstruments, data, streamStatus } = useLiveData();
  const status = data?.marketStatus;
  const preOpen = status === 'PRE_OPEN' || (!status && isPreOpenSession());
  const active = status && status !== 'UNKNOWN' ? status !== 'CLOSED' : isMarketActive();
  const [quotes, setQuotes] = useState<Map<string, Quote>>(new Map());
  const [fetching, setFetching] = useState(false);
  const [refresh, bump] = useState(0);
  const ticks = useRef(new Map<string, PriceUpdate>());
  const keys = JSON.stringify([...symbols].sort());
  useEffect(() => initialize(), [initialize]);
  useEffect(() => subscribeToPrices(updates => {
    for (const tick of updates) {
      if (tick.ltp > 0 && Number.isFinite(tick.ltp)) ticks.current.set(tick.instrumentKey, tick);
    }
  }), [subscribeToPrices]);

  useEffect(() => {
    const list: string[] = JSON.parse(keys);
    let disposed = false, busy = false;
    const instruments = new Map<string, string>();
    const lastUpdate = new Map<string, number>();
    ticks.current.clear();
    async function poll(force = false) {
      if (document.hidden || disposed || busy) return;
      const now = Date.now();
      const batch = ticks.current;
      ticks.current = new Map();
      for (const [symbol, key] of instruments) {
        if (batch.has(key)) lastUpdate.set(symbol, now);
      }
      const missing = force ? list : list.filter(s => !batch.has(instruments.get(s) ?? '') &&
        (reviewing || now - (lastUpdate.get(s) ?? 0) >= 15000));
      if (batch.size) {
        setQuotes(previous => {
          const next = new Map(previous);
          for (const symbol of list) {
            const old = previous.get(symbol);
            const tick = old?.key && batch.get(old.key);
            if (!tick || !old || (tick.tradeTime && old.tradeTime && tick.tradeTime < old.tradeTime)) continue;
            next.set(symbol, { ...old, price: tick.ltp, movement: tick.ltp - (old.price ?? tick.ltp),
              indicative: preOpen && !!tick.iep, tradeTime: tick.tradeTime, checked: now, stale: false });
          }
          return next;
        });
      }
      if (!missing.length) return;
      busy = true;
      for (const symbol of missing) lastUpdate.set(symbol, now);
      if (force) setFetching(true);
      try {
        const results = await getRebalanceQuotes(missing, preOpen);
        if (disposed) return;
        const subscriptions = [];
        for (const item of results) {
          if (item.key && !instruments.has(item.symbol)) {
            instruments.set(item.symbol, item.key);
            subscriptions.push({ symbol: item.canonical, instrumentKey: item.key });
          }
        }
        if (subscriptions.length) subscribeToInstruments(subscriptions);
        setQuotes(previous => {
          const next = new Map(previous);
          for (const item of results) {
            const old = previous.get(item.symbol);
            if (old?.tradeTime && item.tradeTime && old.tradeTime > item.tradeTime && !item.indicative) continue;
            const valid = !!item.price && item.price > 0 && Number.isFinite(item.price);
            next.set(item.symbol, { ...item, price: valid ? item.price : old?.price, stale: !valid,
              tradeTime: valid ? item.tradeTime : old?.tradeTime, checked: valid ? now : old?.checked ?? 0,
              movement: valid && old?.price ? item.price! - old.price : 0 });
          }
          return next;
        });
      } catch {
        if (!disposed) setQuotes(old => new Map(Array.from(old, ([key, q]) =>
          [key, missing.includes(key) ? { ...q, stale: true } : q])));
      } finally {
        busy = false;
        if (!disposed) setFetching(false);
      }
    }
    if (list.length) void poll(true);
    // Keep failures visible even if a request stalls or the browser loses connectivity.
    const markStale = (cutoff: number) => setQuotes(previous => {
      if (![...previous.values()].some(q => !q.stale && q.checked < cutoff)) return previous;
      return new Map(Array.from(previous, ([symbol, q]) =>
        [symbol, q.checked < cutoff ? { ...q, stale: true } : q]));
    });
    const offline = () => markStale(Infinity);
    const watchdog = active ? setInterval(() => markStale(Date.now() - (reviewing ? 15000 : 45000)), 5000) : undefined;
    window.addEventListener('offline', offline);
    const interval = active ? setInterval(() => void poll(), reviewing ? 5000 : 1000) : undefined;
    const resume = () => {
      ticks.current.clear();
      if (!document.hidden) void poll(true);
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    return () => {
      disposed = true;
      clearInterval(interval);
      clearInterval(watchdog);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
    };
  }, [keys, preOpen, active, reviewing, refresh, subscribeToInstruments, streamStatus]);

  return { quotes, fetching, active, preOpen, streamStatus, refresh: useCallback(() => bump(x => x + 1), []) };
}
