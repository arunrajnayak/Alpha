'use server';

import { prisma } from '@/lib/db';
import { WeeklyPortfolioSnapshot, MonthlyPortfolioSnapshot } from '@prisma/client';

export async function getDailySnapshots(offset = 0, sort = 'date', direction: 'asc' | 'desc' = 'desc', allDays = false) {
  if (!Number.isSafeInteger(offset) || offset < 0 ||
      !['date', 'portfolioNAV', 'dailyReturn', 'cashflow', 'dailyPnL', 'drawdown'].includes(sort) ||
      !['asc', 'desc'].includes(direction)) throw new Error('Invalid snapshot query');

  const order = sort === 'date' || sort === 'portfolioNAV' ? direction : { sort: direction, nulls: 'last' as const };
  const rows = await prisma.dailyPortfolioSnapshot.findMany({
    where: allDays ? {} : { OR: [
      { dailyReturn: { gt: 0.000001 } }, { dailyReturn: { lt: -0.000001 } },
      { cashflow: { gt: 0.01 } }, { cashflow: { lt: -0.01 } },
    ] },
    orderBy: [{ [sort]: order }, { id: 'desc' }],
    skip: offset, take: 101,
    select: { id: true, date: true, totalEquity: true, investedCapital: true, portfolioNAV: true,
      cashflow: true, dailyPnL: true, dailyReturn: true, drawdown: true },
  });
  return { rows: rows.slice(0, 100), next: rows.length > 100 ? offset + 100 : null };
}

export async function getWeeklySnapshots(): Promise<WeeklyPortfolioSnapshot[]> {
  try {
    const snapshots = await prisma.weeklyPortfolioSnapshot.findMany({
      orderBy: {
        date: 'desc',
      },
    });
    return snapshots;
  } catch (error) {
    console.error('Failed to fetch weekly snapshots:', error);
    throw error;
  }
}

export async function getMonthlySnapshots(): Promise<MonthlyPortfolioSnapshot[]> {
  try {
    const snapshots = await prisma.monthlyPortfolioSnapshot.findMany({
      orderBy: {
        date: 'desc',
      },
    });

    // Deduplicate by year-month (keeping the latest snapshot per calendar month)
    const map = new Map<string, MonthlyPortfolioSnapshot>();
    for (const snapshot of snapshots) {
      const d = new Date(snapshot.date);
      const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
      if (!map.has(key)) {
        map.set(key, snapshot);
      }
    }
    return Array.from(map.values());
  } catch (error) {
    console.error('Failed to fetch monthly snapshots:', error);
    throw error;
  }
}
