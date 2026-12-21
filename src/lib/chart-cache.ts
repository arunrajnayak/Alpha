import 'server-only';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 150;
const store = new Map<string, CacheEntry<unknown>>();

export function getCachedChartData<T>(key: string): T | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return undefined;
  }
  // Refresh insertion order for basic LRU eviction
  store.delete(key);
  store.set(key, entry);
  return entry.value as T;
}

export function setCachedChartData<T>(key: string, value: T, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (store.has(key)) {
    store.delete(key);
  } else if (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function getCandleCacheTTL(interval: string, toDate: string, todayYmd: string, marketOpen: boolean): number {
  const isHistoricalOnly = toDate < todayYmd;
  if (isHistoricalOnly) {
    return 6 * 60 * 60 * 1000; // 6 hours for closed historical chunks
  }
  if (interval === '5minute') {
    return marketOpen ? 30 * 1000 : 60 * 60 * 1000; // 30s live, 1h after close
  }
  return marketOpen ? 10 * 60 * 1000 : 60 * 60 * 1000; // 10m live, 1h after close
}
