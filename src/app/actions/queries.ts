'use server';

import xirr from 'xirr';
import { getPortfolioHoldings, getPortfolioRealizedStats, getCachedTransactionCashFlows } from '@/lib/finance';
import { getPortfolioExits } from '@/lib/exits';
import { calculateNetCapitalGainsTax } from '@/lib/charges';
import { getTotalDividends } from '@/lib/dividends';
import { prisma } from '@/lib/db';
import { getWeeklySnapshots } from '@/app/actions/snapshots';
import { PortfolioHolding, SectorAllocation } from '@/lib/types';
import { unstable_cache } from 'next/cache';
import { todayISTYmd } from '@/lib/tz';
import { computeCalendarPeriodReturnPct } from '@/lib/finance/period-returns';
import { subYears } from 'date-fns';
import { financeLogger } from '@/lib/logger';

// ============== Portfolio Queries ==============

export async function fetchPortfolioHoldings() {
  const currentHoldings = await getPortfolioHoldings({ includeDemergers: true }) as Omit<PortfolioHolding, 'priceHistory'>[];
  const holdingsWithCharts: PortfolioHolding[] = currentHoldings.map(h => ({
    ...h,
    priceHistory: [] // Lazy loaded by LazySparkline component
  }));
  return holdingsWithCharts;
}

export async function fetchHistoricalHoldings() {
  const { getHistoricalPortfolioHoldings } = await import('@/lib/finance');
  return getHistoricalPortfolioHoldings();
}

// ============== Dashboard Queries ==============

async function getDashboardDataInternal() {
  const [
    holdings,
    realizedStats,
    snapshots,
    latestWeekly,
    monthlySnapshots,
    exits,
    totalDividends,
    cashFlows,
  ] = await Promise.all([
    getPortfolioHoldings(),
    getPortfolioRealizedStats(),
    prisma.dailyPortfolioSnapshot.findMany({
      orderBy: { date: 'asc' },
      select: {
        date: true,
        portfolioNAV: true,
        niftyNAV: true,
        nifty500Momentum50NAV: true,
        niftyMidcap100NAV: true,
        niftySmallcap250NAV: true,
        niftyMicrocap250NAV: true,
        investedCapital: true,
        totalEquity: true,
        dailyPnL: true,
        dailyReturn: true,
        drawdown: true,
        xirr: true,
        cagr: true,
      }
    }),
    prisma.weeklyPortfolioSnapshot.findFirst({
      orderBy: { date: 'desc' },
      select: {
        largeCapPercent: true,
        midCapPercent: true,
        smallCapPercent: true,
        microCapPercent: true,
        nanoCapPercent: true,
      }
    }),
    prisma.monthlyPortfolioSnapshot.findMany({
      orderBy: { date: 'desc' },
      select: {
        date: true,
        monthlyReturn: true,
      }
    }),
    getPortfolioExits(),
    getTotalDividends().catch(() => 0), // graceful fallback before migration
    getCachedTransactionCashFlows().catch(async () => {
      const transactions = await prisma.transaction.findMany({
        orderBy: { date: 'asc' },
        select: { type: true, quantity: true, price: true, date: true }
      });
      return transactions.map((t) => ({
        amount: t.type === 'BUY' ? -(t.quantity * t.price) : (t.quantity * t.price),
        when: t.date
      }));
    }),
  ]);

  const totalCurrentValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);
  const costBasis = holdings.reduce((sum, h) => sum + h.invested, 0);
  const totalMarketCapCr = holdings.reduce((sum, h) => sum + (h.marketCap > 0 ? h.marketCap : 0), 0);
  const latestSnapshot = snapshots[snapshots.length - 1];
  // Net invested capital from latest daily snapshot (matches /snapshots table and chart)
  const totalInvested = latestSnapshot?.investedCapital ?? costBasis;
  const totalRealizedPnL = realizedStats.realizedPnL;
  const totalUnrealizedPnL = totalCurrentValue - costBasis;
  const totalPnL = totalRealizedPnL + totalUnrealizedPnL;

  // Compute XIRR synchronously from cash flows already fetched in parallel above
  let xirrValue = 0;
  if (totalCurrentValue > 0 && cashFlows.length > 0) {
    try {
      const normalizedFlows = cashFlows.map((f) => ({
        amount: f.amount,
        when: f.when instanceof Date ? f.when : new Date(f.when),
      }));
      normalizedFlows.push({ amount: totalCurrentValue, when: new Date() });
      xirrValue = xirr(normalizedFlows) * 100;
    } catch (e) {
      financeLogger.error('XIRR Calculation failed:', e);
    }
  }

  // Tuples omit repeated keys while retaining every observation for full-range charts.
  const chartData = snapshots.map(row => [
    row.date, row.portfolioNAV, row.niftyNAV, row.nifty500Momentum50NAV, row.niftyMidcap100NAV,
    row.niftySmallcap250NAV, row.niftyMicrocap250NAV, row.investedCapital, row.totalEquity,
    row.dailyPnL, row.dailyReturn, row.drawdown, row.xirr, row.cagr,
  ] as const);

  // In-memory derivation of dashboardStats (avoids 6 separate DB queries)
  const latestDaily = snapshots[snapshots.length - 1];

  // WTD, MTD, YTD anchored to the last trading day close strictly BEFORE the period start (IST)
  const weekReturn = computeCalendarPeriodReturnPct(snapshots, 'WTD');
  const monthReturn = computeCalendarPeriodReturnPct(snapshots, 'MTD');
  const yearReturn = computeCalendarPeriodReturnPct(snapshots, 'YTD');

  // Calculate 1Y return: from snapshot ~1 year ago (last close <= 1Y ago, else first >= 1Y ago)
  const oneYearAgo = subYears(new Date(), 1);
  const oneYearSnapshot = snapshots.find(s => new Date(s.date) >= oneYearAgo);
  let oneYearReturn = 0;
  if (oneYearSnapshot && latestDaily && oneYearSnapshot.portfolioNAV > 0) {
    oneYearReturn = ((latestDaily.portfolioNAV / oneYearSnapshot.portfolioNAV) - 1) * 100;
  }

  const dashboardStats = {
    currentNAV: latestDaily?.portfolioNAV || 0,
    currentDD: (latestDaily?.drawdown || 0) * 100,
    weekReturn,
    monthReturn,
    yearReturn,
    oneYearReturn
  };

  // Calculate sector allocations
  const sectorMap = new Map<string, { sector: string, value: number, count: number }>();
  holdings.forEach(h => {
    const sector = h.sector || 'Unknown';
    const existing = sectorMap.get(sector) || { sector, value: 0, count: 0 };
    existing.value += h.currentValue;
    existing.count += 1;
    sectorMap.set(sector, existing);
  });

  const sectorAllocations: SectorAllocation[] = Array.from(sectorMap.values()).map(s => ({
    ...s,
    allocation: totalCurrentValue > 0 ? (s.value / totalCurrentValue) * 100 : 0,
    dayChangePercent: 0
  })).sort((a, b) => b.value - a.value);

  const cagrValue = latestSnapshot && latestSnapshot.cagr != null ? latestSnapshot.cagr * 100 : null;

  let niftyCagr: number | null = null;
  let nifty500M50Cagr: number | null = null;
  let niftyMidcapCagr: number | null = null;
  let niftySmallcapCagr: number | null = null;

  if (snapshots.length > 0 && latestSnapshot) {
    const firstSnapshot = snapshots[0];
    const d1 = new Date(firstSnapshot.date);
    const d2 = new Date(latestSnapshot.date);
    const daysElapsed = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24)));

    if (latestSnapshot.niftyNAV) {
      niftyCagr = (Math.pow(latestSnapshot.niftyNAV / 100, 365 / daysElapsed) - 1) * 100;
    }
    if (latestSnapshot.nifty500Momentum50NAV) {
      nifty500M50Cagr = (Math.pow(latestSnapshot.nifty500Momentum50NAV / 100, 365 / daysElapsed) - 1) * 100;
    }
    if (latestSnapshot.niftyMidcap100NAV) {
      niftyMidcapCagr = (Math.pow(latestSnapshot.niftyMidcap100NAV / 100, 365 / daysElapsed) - 1) * 100;
    }
    if (latestSnapshot.niftySmallcap250NAV) {
      niftySmallcapCagr = (Math.pow(latestSnapshot.niftySmallcap250NAV / 100, 365 / daysElapsed) - 1) * 100;
    }
  }

  // Aggregate charges & net tax from exits (zero extra DB calls)
  // Tax uses portfolio-level netting: losses offset gains before applying rate
  const totalCharges = exits.reduce((sum, e) => sum + (e.chargesBreakdown?.totalCharges ?? 0), 0);
  const { totalTax } = calculateNetCapitalGainsTax(exits.map(e => ({ gainLoss: e.gainLoss, timeHeld: e.timeHeld })));

  // Derive live trade performance metrics directly from exits to ensure 100% consistency across dashboard
  const exitWins = exits.filter(e => e.gainLoss > 0);
  const exitLosses = exits.filter(e => e.gainLoss <= 0);
  const totalExits = exits.length;
  const livePortfolioStats = {
    largeCapPercent: latestWeekly?.largeCapPercent || 0,
    midCapPercent: latestWeekly?.midCapPercent || 0,
    smallCapPercent: latestWeekly?.smallCapPercent || 0,
    microCapPercent: latestWeekly?.microCapPercent || 0,
    nanoCapPercent: latestWeekly?.nanoCapPercent || 0,
    winPercent: totalExits > 0 ? (exitWins.length / totalExits) * 100 : 0,
    lossPercent: totalExits > 0 ? (exitLosses.length / totalExits) * 100 : 0,
    avgWinnerGain: exitWins.length > 0 ? exitWins.reduce((s, e) => s + e.changePercent, 0) / exitWins.length : 0,
    avgLoserLoss: exitLosses.length > 0 ? exitLosses.reduce((s, e) => s + e.changePercent, 0) / exitLosses.length : 0,
    avgHoldingPeriod: totalExits > 0 ? exits.reduce((s, e) => s + e.timeHeld, 0) / totalExits : 0,
  };

  // Lean monthly snapshots: deduplicate and keep date + monthlyReturn
  const monthlyMap = new Map<string, { date: Date; monthlyReturn: number | null }>();
  for (const m of monthlySnapshots) {
    const d = new Date(m.date);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
    if (!monthlyMap.has(key)) {
      monthlyMap.set(key, { date: m.date, monthlyReturn: m.monthlyReturn });
    }
  }
  const leanMonthlySnapshots = Array.from(monthlyMap.values());

  // Prune exits payload (strip heavy breakdown objects to reduce payload size)
  const clientExits = exits.map(e => ({
    id: e.id,
    symbol: e.symbol,
    sellDate: e.sellDate,
    buyDate: e.buyDate,
    buyPrice: e.buyPrice,
    sellPrice: e.sellPrice,
    changePercent: e.changePercent,
    gainLoss: e.gainLoss,
    timeHeld: e.timeHeld,
    marketCapCategory: e.marketCapCategory,
    netGainLoss: e.netGainLoss,
    quantity: e.quantity,
  }));

  // Prune holdings payload for ExitsScatterChart
  const clientHoldings = holdings.map(h => ({
    symbol: h.symbol,
    quantity: h.quantity,
    invested: h.invested,
    currentValue: h.currentValue,
    price: h.price,
    pnl: h.pnl,
    pnlPercent: h.pnlPercent,
    marketCap: h.marketCap,
    marketCapCategory: h.marketCapCategory,
    sector: h.sector,
    holdingPeriodDays: h.holdingPeriodDays,
  }));

  return {
    holdings: clientHoldings,
    portfolioStats: livePortfolioStats,
    dashboardStats,
    chartData,
    monthlySnapshots: leanMonthlySnapshots,
    exits: clientExits,
    sectorAllocations,
    totalCurrentValue,
    totalInvested,
    costBasis,
    totalMarketCapCr,
    totalPnL,
    totalRealizedPnL,
    totalUnrealizedPnL,
    totalCharges,
    totalTax,
    totalDividends,
    xirrValue,
    cagrValue,
    niftyCagr,
    nifty500M50Cagr,
    niftyMidcapCagr,
    niftySmallcapCagr,
  };
}

const getCachedDashboardData = unstable_cache(
  getDashboardDataInternal,
  ['dashboard-data-v5'],
  { revalidate: 60, tags: ['portfolio-data', 'dashboard-stats', 'transactions'] }
);

export async function fetchDashboardData() {
  try {
    return await getCachedDashboardData();
  } catch (error) {
    financeLogger.warn('Failed to get cached dashboard data, falling back to direct fetch:', error);
    return getDashboardDataInternal();
  }
}

// Lazy-loaded lean weekly snapshots for dashboard history modals
async function getWeeklySnapshotsLeanInternal() {
  const weeklySnapshots = await prisma.weeklyPortfolioSnapshot.findMany({
    orderBy: { date: 'desc' },
    select: {
      date: true,
      largeCapPercent: true,
      midCapPercent: true,
      smallCapPercent: true,
      microCapPercent: true,
      nanoCapPercent: true,
      marketCap: true,
      sectorAllocation: true,
      weeklyReturn: true,
    }
  });

  return weeklySnapshots.map(w => {
    let cleanAllocs: { sector: string; allocation: number }[] = [];
    if (w.sectorAllocation) {
      try {
        const parsed = JSON.parse(w.sectorAllocation);
        cleanAllocs = parsed.map((a: { sector: string; allocation: number }) => ({
          sector: a.sector,
          allocation: a.allocation,
        }));
      } catch {}
    }
    return {
      date: w.date,
      largeCapPercent: w.largeCapPercent,
      midCapPercent: w.midCapPercent,
      smallCapPercent: w.smallCapPercent,
      microCapPercent: w.microCapPercent,
      nanoCapPercent: w.nanoCapPercent,
      marketCap: w.marketCap,
      sectorAllocation: JSON.stringify(cleanAllocs),
    };
  });
}

const getCachedWeeklySnapshotsLean = unstable_cache(
  getWeeklySnapshotsLeanInternal,
  ['weekly-snapshots-lean-v1'],
  { revalidate: 300, tags: ['portfolio-data', 'dashboard-stats'] }
);

export async function fetchWeeklySnapshotsLean() {
  try {
    return await getCachedWeeklySnapshotsLean();
  } catch (error) {
    financeLogger.warn('Failed to get cached lean weekly snapshots, falling back:', error);
    return getWeeklySnapshotsLeanInternal();
  }
}

// ============== Trades Queries ==============

// Cursor is exclusive of the last complete IST day. Never split an order group.
export async function fetchTransactions(search = '', before?: string) {
  const where = {
    type: { notIn: ['SPLIT', 'BONUS'] },
    ...(search ? { symbol: { contains: search } } : {}),
    ...(before ? { date: { lt: new Date(before) } } : {}),
  };
  const orderBy = [{ date: 'desc' as const }, { id: 'desc' as const }];
  const rows = await prisma.transaction.findMany({ where, orderBy, take: 251 });
  if (rows.length <= 250) return { rows, next: null };

  const start = new Date(todayISTYmd(rows[249].date) + 'T00:00:00+05:30');
  if (rows[250].date < start) return { rows: rows.slice(0, 250), next: start.toISOString() };

  const followingDay = new Date(start.getTime() + 86400000);
  const priorDays = rows.filter(row => row.date >= followingDay);
  if (priorDays.length) {
    const last = new Date(todayISTYmd(priorDays[priorDays.length - 1].date) + 'T00:00:00+05:30');
    return { rows: priorDays, next: last.toISOString() };
  }
  // A single trading day can exceed the page size.
  const day = await prisma.transaction.findMany({
    where: { ...where, date: { gte: start, lt: new Date(start.getTime() + 86400000) } }, orderBy,
  });
  return { rows: day, next: start.toISOString() };
}

export async function fetchSymbolMappings() {
  const mappings = await prisma.symbolMapping.findMany();
  return mappings.reduce((acc: Record<string, string>, curr) => {
    acc[curr.oldSymbol] = curr.newSymbol;
    return acc;
  }, {} as Record<string, string>);
}

// ============== Exits Queries ==============

export async function fetchPortfolioExits() {
  return getPortfolioExits();
}

// ============== Snapshot Queries ==============

export async function fetchWeeklySnapshots() {
  return getWeeklySnapshots();
}
