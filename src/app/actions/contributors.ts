'use server';

import { unstable_cache } from 'next/cache';
import { getPeriodContributors, resolveMarketEndContext, type MarketEndContext } from '@/lib/finance/contributors';
import { financeLogger } from '@/lib/logger';
import type { PeriodContributorsResponse } from '@/lib/types';

const getCachedPeriodContributorsOffHours = unstable_cache(
  (ctx: MarketEndContext) => getPeriodContributors(ctx),
  ['dashboard-period-contributors-offhours-v3'],
  { revalidate: 300, tags: ['portfolio-data', 'dashboard-stats', 'transactions'] }
);

const getCachedPeriodContributorsLive = unstable_cache(
  (ctx: MarketEndContext) => getPeriodContributors(ctx),
  ['dashboard-period-contributors-live-v3'],
  { revalidate: 60, tags: ['portfolio-data', 'dashboard-stats', 'transactions'] }
);

export async function fetchPeriodContributors(): Promise<PeriodContributorsResponse> {
  const ctx = await resolveMarketEndContext();
  const getter = ctx.usesLivePrices
    ? getCachedPeriodContributorsLive
    : getCachedPeriodContributorsOffHours;

  try {
    return await getter(ctx);
  } catch (error) {
    financeLogger.warn('Failed to get cached period contributors, falling back to direct fetch:', error);
    return getPeriodContributors(ctx);
  }
}
