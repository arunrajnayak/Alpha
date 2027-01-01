'use client';

import { useRef } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery, UseQueryOptions, type QueryClient } from '@tanstack/react-query';
import { 
  fetchPortfolioHoldings, 
  fetchHistoricalHoldings,
  fetchDashboardData,
  fetchTransactions,
  fetchSymbolMappings,
  fetchPortfolioExits,
  fetchWeeklySnapshots,
  fetchWeeklySnapshotsLean
} from '@/app/actions/queries';
import { fetchRebalanceImpact } from '@/app/actions/rebalance-impact';
import { fetchPeriodContributors } from '@/app/actions/contributors';

// Query key factories for consistency
export const queryKeys = {
  portfolio: {
    all: ['portfolio'] as const,
    holdings: () => [...queryKeys.portfolio.all, 'holdings'] as const,
    historical: () => [...queryKeys.portfolio.all, 'historical'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    data: () => [...queryKeys.dashboard.all, 'data'] as const,
    contributors: () => [...queryKeys.dashboard.all, 'contributors'] as const,
  },
  trades: {
    all: ['trades'] as const,
    transactions: () => [...queryKeys.trades.all, 'transactions'] as const,
    mappings: () => [...queryKeys.trades.all, 'mappings'] as const,
  },
  exits: {
    all: ['exits'] as const,
    impact: () => [...queryKeys.exits.all, 'impact'] as const,
    list: () => [...queryKeys.exits.all, 'list'] as const,
  },
  snapshots: {
    all: ['snapshots'] as const,
    daily: () => [...queryKeys.snapshots.all, 'daily'] as const,
    weekly: () => [...queryKeys.snapshots.all, 'weekly'] as const,
    weeklyLean: () => [...queryKeys.snapshots.all, 'weekly-lean'] as const,
  },
};

// Trade changes affect holdings, performance, exits and snapshots, but not market history.
export function invalidatePortfolioData(client: QueryClient) {
  const roots = new Set<string>(Object.values(queryKeys).map(group => group.all[0]));
  return client.invalidateQueries({ predicate: query => roots.has(String(query.queryKey[0])) });
}

// Wrap Server Actions so React Query's non-serializable context stays on the client.
// ============== Portfolio Hooks ==============

export function usePortfolioHoldings(initial: Promise<Awaited<ReturnType<typeof fetchPortfolioHoldings>> | null>) {
  const preload = useRef(initial);
  return useQuery({
    queryKey: queryKeys.portfolio.holdings(),
    queryFn: async () => {
      const request = preload.current;
      preload.current = Promise.resolve(null);
      return (await request) ?? fetchPortfolioHoldings();
    },
    refetchOnMount: 'always',
    staleTime: 60 * 1000,
  });
}

export function useHistoricalHoldings(options?: Omit<UseQueryOptions<Awaited<ReturnType<typeof fetchHistoricalHoldings>>>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.portfolio.historical(),
    queryFn: () => fetchHistoricalHoldings(),
    staleTime: 5 * 60 * 1000, // 5 minutes - only changes on recompute
    ...options,
  });
}

// ============== Dashboard Hooks ==============

export function useDashboardData(options?: Omit<UseQueryOptions<Awaited<ReturnType<typeof fetchDashboardData>>>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.dashboard.data(),
    queryFn: () => fetchDashboardData(),
    staleTime: 60 * 1000,
    ...options,
  });
}

export function usePeriodContributors(options?: Omit<UseQueryOptions<Awaited<ReturnType<typeof fetchPeriodContributors>>>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.dashboard.contributors(),
    queryFn: () => fetchPeriodContributors(),
    staleTime: 60 * 1000,
    ...options,
  });
}

// ============== Trades Hooks ==============

export function useTransactions(search: string) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.trades.transactions(), search],
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchTransactions(search, pageParam),
    getNextPageParam: page => page.next,
    staleTime: 5 * 60_000,
    gcTime: search ? 60_000 : 5 * 60_000,
  });
}

export function useSymbolMappings(options?: Omit<UseQueryOptions<Awaited<ReturnType<typeof fetchSymbolMappings>>>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.trades.mappings(),
    queryFn: () => fetchSymbolMappings(),
    staleTime: 5 * 60 * 1000, // 5 minutes - less frequently changed
    ...options,
  });
}

// ============== Exits Hooks ==============

export function useRebalanceImpact(open: boolean) {
  return useQuery({
    queryKey: queryKeys.exits.impact(),
    queryFn: () => fetchRebalanceImpact(),
    enabled: open,
    staleTime: 5 * 60_000,
  });
}

export function usePortfolioExits(options?: Omit<UseQueryOptions<Awaited<ReturnType<typeof fetchPortfolioExits>>>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.exits.list(),
    queryFn: () => fetchPortfolioExits(),
    staleTime: 5 * 60 * 1000, // 5 minutes - only changes on recompute
    ...options,
  });
}

// ============== Snapshot Hooks ==============

export function useWeeklySnapshots(options?: Omit<UseQueryOptions<Awaited<ReturnType<typeof fetchWeeklySnapshots>>>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.snapshots.weekly(),
    queryFn: () => fetchWeeklySnapshots(),
    staleTime: 5 * 60 * 1000,
    ...options,
  });
}

export function useWeeklySnapshotsLean(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.snapshots.weeklyLean(),
    queryFn: () => fetchWeeklySnapshotsLean(),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}
