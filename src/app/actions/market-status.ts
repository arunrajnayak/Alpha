'use server';

import { prisma } from '@/lib/db';
import type { MarketTiming } from '@/lib/upstox-client';
import { getMarketStatus } from '@/lib/market-holidays-cache';
import { todayISTYmd } from '@/lib/tz';

export interface MarketStatusResult {
    isOpen: boolean;
    isPreOpen?: boolean;
    status: string;
    timings: MarketTiming[];
    nextOpen?: string;
    lastDataDate: string | null;
    casStatus?: string;
    isCAS?: boolean;
}

export async function checkMarketStatus(): Promise<MarketStatusResult> {
  try {
      // Fetch latest snapshot date first (independent of Upstox token)
      // We look for the latest resolved snapshot to indicate "Valid Data Date"
      const latestSnapshot = await prisma.dailyPortfolioSnapshot.findFirst({
        orderBy: { date: 'desc' },
        select: { date: true }
      });
      
      let lastDataDate = latestSnapshot?.date ? latestSnapshot.date.toISOString().split('T')[0] : null;

      const session = await getMarketStatus();
      if (session.closeTime && Date.now() >= session.closeTime.getTime()) {
          lastDataDate = todayISTYmd();
      }
      return {
          isOpen: session.isOpen,
          isPreOpen: session.isPreOpen,
          status: session.reason,
          timings: session.timings,
          nextOpen: session.nextOpen?.toISOString(),
          lastDataDate,
          casStatus: session.casStatus,
          isCAS: session.isCAS,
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
