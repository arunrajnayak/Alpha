'use server';

import { unstable_cache } from 'next/cache';
import { getPeriodContributors } from '@/lib/finance';
import { hasValidToken } from '@/lib/upstox-client';
import { isMarketOpenAsync } from '@/lib/marketHours';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { getSpecialTradingDays } from '@/lib/upstox/market-info';
import { isPreMarketClosed } from '@/lib/market-status-utils';
import { istDateParts, istDayOfWeek, todayISTYmd } from '@/lib/tz';
import { financeLogger } from '@/lib/logger';
import type { PeriodContributorsResponse } from '@/lib/types';

const getCachedPeriodContributors = unstable_cache(
  getPeriodContributors,
  ['dashboard-period-contributors-v2'],
  { revalidate: 300, tags: ['portfolio-data', 'dashboard-stats', 'transactions'] }
);

export async function fetchPeriodContributors(): Promise<PeriodContributorsResponse> {
  const now = new Date();
  const todayYmd = todayISTYmd(now);
  const dow = istDayOfWeek(now);
  const currentYear = istDateParts(now).year;

  const [hasToken, isMarketOpen, isHoliday, specialDays] = await Promise.all([
    hasValidToken().catch(() => false),
    isMarketOpenAsync().catch(() => false),
    isTradingHoliday(now).catch(() => false),
    getSpecialTradingDays(currentYear).catch(() => new Set<string>()),
  ]);

  const isTradingDayToday = specialDays.has(todayYmd) || (dow >= 1 && dow <= 5 && !isHoliday);
  const shouldUseLivePrices = hasToken && (isMarketOpen || (isTradingDayToday && !isPreMarketClosed(now)));

  if (shouldUseLivePrices) {
    return getPeriodContributors();
  }

  try {
    return await getCachedPeriodContributors();
  } catch (error) {
    financeLogger.warn('Failed to get cached period contributors, falling back to direct fetch:', error);
    return getPeriodContributors();
  }
}
