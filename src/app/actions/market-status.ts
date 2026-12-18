'use server';

import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/db';
import { MarketTiming, hasValidToken } from '@/lib/upstox-client';
import { getExchangeStatusCached, getMarketTimingsCached } from '@/lib/market-holidays-cache';
import { todayISTYmd } from '@/lib/tz';
import { logger } from '@/lib/logger';

const marketStatusLogger = logger.scope('MarketStatus');

export interface MarketStatusResult {
    isOpen: boolean;
    status: string;
    timings: MarketTiming[];
    nextOpen?: string;
    lastDataDate: string | null;
    casStatus?: string;
    isCAS?: boolean;
}

const getLatestSnapshotDateCached = unstable_cache(
  async () => {
    const latestSnapshot = await prisma.dailyPortfolioSnapshot.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    return latestSnapshot?.date ? latestSnapshot.date.toISOString().split('T')[0] : null;
  },
  ['latest-snapshot-date'],
  { revalidate: 300, tags: ['portfolio-data'] }
);

export async function checkMarketStatus(date: string): Promise<MarketStatusResult> {
  try {
      // Fetch latest snapshot date first (cached, independent of Upstox token)
      let lastDataDate = await getLatestSnapshotDateCached();

      // Check for valid token BEFORE trying to fetch timings
      const hasToken = await hasValidToken();
      if (!hasToken) {
           return {
               isOpen: false,
               status: 'Status Unavailable',
               timings: [],
               lastDataDate
           };
      }

      // Check Exchange Status API for CAS (cached, skipped outside 15:25-16:05 IST)
      let casStatus: string | undefined;
      let isCAS = false;
      try {
          const exchangeStatus = await getExchangeStatusCached('NSE_EQ');
          const casInfo = exchangeStatus?.cas_eligible_status;
          if (casInfo?.status) {
              casStatus = casInfo.status;
              if (['CAS_LM_START', 'CAS_M_STOP', 'CAS_STOP', 'CTS_CLOSE'].includes(casStatus)) {
                  isCAS = true;
              }
          }
      } catch (e) {
          marketStatusLogger.warn('Failed to fetch CAS status:', e);
      }

      // Fetch official timings from cached Upstox market timings
      const allTimings = await getMarketTimingsCached(date);


      // Filter for NSE Equity (or NSE in general)
      const nseTimings = allTimings.filter(t => t.exchange === 'NSE');

      if (nseTimings.length === 0) {
          return {
              isOpen: false,
              status: 'Closed (Holiday/Weekend)',
              timings: [],
              lastDataDate,
              casStatus,
              isCAS
          };
      }
      
      const now = Date.now();
      const isOpen = nseTimings.some(t => now >= t.start_time && now <= t.end_time) || isCAS;

      // If market traded today and has closed, the effective data date is today
      // (even if today's EOD snapshot hasn't been written to DB yet)
      if (!isOpen && nseTimings.every(t => t.end_time < now)) {
          lastDataDate = todayISTYmd();
      }

      let status = isCAS ? `Closing Auction Session (${casStatus})` : (isOpen ? 'Live' : 'Closed');
      
      // Enhance status message
      if (!isOpen) {
          const upcomings = nseTimings.filter(t => t.start_time > now);
          if (upcomings.length > 0) {
              const next = upcomings[0];
              const nextDate = new Date(next.start_time);
              status = `Closed (Opens ${nextDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })})`;
          } else if (nseTimings.some(t => t.end_time < now)) {
               status = 'Closed (Market Ended)';
          }
      }

      return {
          isOpen,
          status,
          timings: nseTimings,
          lastDataDate,
          casStatus,
          isCAS
      };

  } catch (error: any) {
      const errorMessage = error?.message || '';
      if (errorMessage.includes('no such table')) {
          console.error('[Market Status] Database initialization error: Missing tables. Run "npx prisma db push".');
          return {
              isOpen: false,
              status: 'Database Not Initialized',
              timings: [],
              lastDataDate: null
          };
      }

      console.error('Failed to fetch market timings:', error);
      // Fallback
      return {
          isOpen: false,
          status: 'Status Unavailable',
          timings: [],
          lastDataDate: null
      };
  }
}
