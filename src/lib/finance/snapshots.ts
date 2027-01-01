import { prisma } from '@/lib/db';
import { format, subYears, subDays } from 'date-fns';
import { unstable_cache, revalidateTag } from 'next/cache';
import { financeLogger } from '@/lib/logger';
import { todayISTYmd, todayUTCMidnightForISTDay, utcMidnightOfISTDate } from '@/lib/tz';
import { computePeriodReturnPct, getPeriodStartYmd } from './period-returns';
import { getPortfolioHoldings, computeMarketCapSegmentation } from './holdings';
import { ACTIVE_HOLDING_QTY_THRESHOLD } from './market-cap-lookup';
import { computePortfolioState } from './recalculation';
import { roundPercent, roundEquity, roundPrice } from '../precision-utils';
import { SectorAllocation } from '../types';
import { getPortfolioExits } from '../exits';

export async function getDashboardHistory(days?: number) {
    // Only apply date filter if days is provided
    let whereClause = {};

    if (days) {
        const today = new Date();
        const startDate = new Date();
        startDate.setDate(today.getDate() - days);
        whereClause = {
            date: {
                gte: startDate
            }
        };
    }

    const snapshots = await prisma.dailyPortfolioSnapshot.findMany({
        where: whereClause,
        orderBy: {
            date: 'asc'
        },
        select: {
            date: true,
            totalEquity: true,
            portfolioNAV: true,
            drawdown: true
        }
    });

    return snapshots.map(s => ({
        date: s.date.toISOString(), // formatting for Recharts
        totalEquity: s.totalEquity,
        portfolioNAV: s.portfolioNAV,
        drawdown: s.drawdown ?? 0
    }));
}

function computeSectorAllocations(holdings: { quantity: number; currentValue: number; sector?: string | null }[]): SectorAllocation[] {
    const sectorAllocMap = new Map<string, { value: number; count: number }>();
    let totalSectorValue = 0;

    for (const h of holdings) {
        if (h.quantity <= 0.001 || h.currentValue <= 0) continue;
        const sector = h.sector || 'Unknown';
        const existing = sectorAllocMap.get(sector) || { value: 0, count: 0 };
        existing.value += h.currentValue;
        existing.count += 1;
        sectorAllocMap.set(sector, existing);
        totalSectorValue += h.currentValue;
    }

    return Array.from(sectorAllocMap.entries()).map(([sector, data]) => ({
        sector,
        value: roundEquity(data.value),
        count: data.count,
        allocation: roundPercent(totalSectorValue > 0 ? (data.value / totalSectorValue) * 100 : 0),
        dayChangePercent: 0
    })).sort((a, b) => b.value - a.value);
}

export async function captureWeeklySnapshot() {
    financeLogger.info("Capturing Weekly Snapshot...");

    // 1. Get latest Daily Snapshot for TotalEquity/NAV/Invested/Date
    const latestDaily = await prisma.dailyPortfolioSnapshot.findFirst({
        orderBy: { date: 'desc' }
    });

    if (!latestDaily) {
        financeLogger.error("No daily snapshot found. Cannot capture weekly stats.");
        return;
    }

    // Anchor weekly snapshot to Friday (or latest weekday) if latest daily is on a weekend
    let snapshotDate = latestDaily.date;
    const dayOfWeek = snapshotDate.getUTCDay();
    if (dayOfWeek === 6) {
        // Saturday -> move to Friday
        snapshotDate = subDays(snapshotDate, 1);
    } else if (dayOfWeek === 0) {
        // Sunday -> move to Friday
        snapshotDate = subDays(snapshotDate, 2);
    }

    // Fetch the daily snapshot for the week-ending date (in case latestDaily was on weekend)
    const dailyForWeek = (snapshotDate.getTime() === latestDaily.date.getTime())
        ? latestDaily
        : (await prisma.dailyPortfolioSnapshot.findFirst({
            where: { date: { lte: snapshotDate } },
            orderBy: { date: 'desc' }
        })) || latestDaily;

    const totalEquity = dailyForWeek.totalEquity;
    const nav = dailyForWeek.portfolioNAV;
    const investedCapital = dailyForWeek.investedCapital;

    // 2. Get Current Holdings
    const holdings = await getPortfolioHoldings();
    const totalMarketCapCr = roundEquity(
        holdings.reduce((sum, h) => sum + (h.quantity > ACTIVE_HOLDING_QTY_THRESHOLD && h.marketCap > 0 ? h.marketCap : 0), 0)
    );

    // 3. Market Cap Segmentation (using AMFI classifications)
    const mcapResult = await computeMarketCapSegmentation(holdings);
    const { large, mid, small, micro, nano } = mcapResult;

    const stockTotal = large + mid + small + micro + nano;
    const largePct = stockTotal > 0 ? (large / stockTotal) * 100 : 0;
    const midPct = stockTotal > 0 ? (mid / stockTotal) * 100 : 0;
    const smallPct = stockTotal > 0 ? (small / stockTotal) * 100 : 0;
    const microPct = stockTotal > 0 ? (micro / stockTotal) * 100 : 0;
    const nanoPct = stockTotal > 0 ? (nano / stockTotal) * 100 : 0;

    // 4. Sector Allocation
    const sectorAllocations = computeSectorAllocations(holdings);

    // 5. Performance Stats (Win/Loss, Hold Days) via PortfolioEngine
    const engine = await computePortfolioState(snapshotDate);
    const tradeStats = engine.getTradeStats();

    const winPercent = roundPercent(tradeStats.winPercent);
    const lossPercent = roundPercent(tradeStats.lossPercent);
    const avgWinnerGain = roundPercent(tradeStats.avgWinnerGain);
    const avgLoserLoss = roundPercent(tradeStats.avgLoserLoss);
    const avgHoldingPeriod = Math.round(tradeStats.avgHoldingPeriod * 10) / 10;

    // Stats
    const xirrVal = roundPercent(latestDaily.xirr ?? 0);
    const pnl = roundEquity(totalEquity - investedCapital);

    // Calc Weekly Return against the last snapshot strictly before the current IST week (Monday)
    let weeklyReturn = 0;
    const weekStart = utcMidnightOfISTDate(getPeriodStartYmd('WTD', todayISTYmd(snapshotDate)));
    const prevSnapshot = await prisma.weeklyPortfolioSnapshot.findFirst({
        where: { date: { lt: weekStart } },
        orderBy: { date: 'desc' }
    });
    if (prevSnapshot && prevSnapshot.nav > 0) {
        weeklyReturn = (nav / prevSnapshot.nav) - 1;
    }

    // Save
    await prisma.weeklyPortfolioSnapshot.upsert({
        where: { date: snapshotDate },
        update: {
             totalEquity: roundEquity(totalEquity),
             nav: roundPrice(nav),
             weeklyReturn: roundPercent(weeklyReturn),
             largeCapPercent: roundPercent(largePct),
             midCapPercent: roundPercent(midPct),
             smallCapPercent: roundPercent(smallPct),
             microCapPercent: roundPercent(microPct),
             nanoCapPercent: roundPercent(nanoPct),

             marketCap: totalMarketCapCr,
             xirr: xirrVal,
             pnl,
             winPercent,
             lossPercent,
             avgHoldingPeriod,
             avgWinnerGain,
             avgLoserLoss,
             sectorAllocation: JSON.stringify(sectorAllocations)
        },
        create: {
             date: snapshotDate,
             totalEquity: roundEquity(totalEquity),
             nav: roundPrice(nav),
             weeklyReturn: roundPercent(weeklyReturn),
             largeCapPercent: roundPercent(largePct),
             midCapPercent: roundPercent(midPct),
             smallCapPercent: roundPercent(smallPct),
             microCapPercent: roundPercent(microPct),
             nanoCapPercent: roundPercent(nanoPct),

             marketCap: totalMarketCapCr,
             xirr: xirrVal,
             pnl,
             winPercent,
             lossPercent,
             avgHoldingPeriod,
             avgWinnerGain,
             avgLoserLoss,
             sectorAllocation: JSON.stringify(sectorAllocations)
        }
    });

    try {
        revalidateTag('portfolio-data', { expire: 0 });
        revalidateTag('dashboard-stats', { expire: 0 });
    } catch {
        // Ignore cache invalidation errors outside request context
    }

    financeLogger.info("Weekly Snapshot Captured.");
}

export async function captureMonthlySnapshot() {
    financeLogger.info("Capturing Monthly Snapshot...");

    // 1. Get latest Daily Snapshot for TotalEquity/NAV/Date
    const latestDaily = await prisma.dailyPortfolioSnapshot.findFirst({
        orderBy: { date: 'desc' }
    });

    if (!latestDaily) {
        financeLogger.error("No daily snapshot found. Cannot capture monthly stats.");
        return;
    }

    const snapshotDate = latestDaily.date;
    const totalEquity = latestDaily.totalEquity;
    const nav = latestDaily.portfolioNAV;
    const investedCapital = latestDaily.investedCapital;

    // Delete any existing monthly snapshot from the same month to prevent duplicates
    // (recalculation may have created one on a different date within this month)
    const monthStart = new Date(Date.UTC(snapshotDate.getUTCFullYear(), snapshotDate.getUTCMonth(), 1));
    const monthEnd = new Date(Date.UTC(snapshotDate.getUTCFullYear(), snapshotDate.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    await prisma.monthlyPortfolioSnapshot.deleteMany({
        where: { date: { gte: monthStart, lte: monthEnd } }
    });

    // 2. Get Current Holdings
    const holdings = await getPortfolioHoldings();
    const totalMarketCapCr = roundEquity(
        holdings.reduce((sum, h) => sum + (h.quantity > ACTIVE_HOLDING_QTY_THRESHOLD && h.marketCap > 0 ? h.marketCap : 0), 0)
    );

    // 3. Market Cap Segmentation (using AMFI classifications)
    const mcapResult = await computeMarketCapSegmentation(holdings);
    const { large, mid, small, micro, nano } = mcapResult;

    const stockTotal = large + mid + small + micro + nano;
    const largePct = stockTotal > 0 ? (large / stockTotal) * 100 : 0;
    const midPct = stockTotal > 0 ? (mid / stockTotal) * 100 : 0;
    const smallPct = stockTotal > 0 ? (small / stockTotal) * 100 : 0;
    const microPct = stockTotal > 0 ? (micro / stockTotal) * 100 : 0;
    const nanoPct = stockTotal > 0 ? (nano / stockTotal) * 100 : 0;

    // 4. Sector Allocation
    const sectorAllocations = computeSectorAllocations(holdings);

    // 5. Performance Stats (Win/Loss, Hold Days, Exits) via PortfolioEngine
    const engine = await computePortfolioState(snapshotDate);
    const tradeStats = engine.getTradeStats();

    const winPercent = roundPercent(tradeStats.winPercent);
    const lossPercent = roundPercent(tradeStats.lossPercent);
    const avgWinnerGain = roundPercent(tradeStats.avgWinnerGain);
    const avgLoserLoss = roundPercent(tradeStats.avgLoserLoss);
    const avgHoldingPeriod = Math.round(tradeStats.avgHoldingPeriod * 10) / 10;

    // Monthly exits
    const monthExits = engine.closedTrades.filter(
        t => t.date >= monthStart && t.date <= monthEnd
    ).length;

    // Calculate active months
    const firstTx = await prisma.transaction.findFirst({
        orderBy: { date: 'asc' },
        select: { date: true }
    });
    const startYear = firstTx ? firstTx.date.getUTCFullYear() : snapshotDate.getUTCFullYear();
    const startMonth = firstTx ? firstTx.date.getUTCMonth() : snapshotDate.getUTCMonth();
    const monthsActive = Math.max(1, (snapshotDate.getUTCFullYear() - startYear) * 12 + (snapshotDate.getUTCMonth() - startMonth) + 1);
    const calculatedAvgExits = tradeStats.closedTradesCount / monthsActive;
    const avgExitsPerMonth = Math.round(calculatedAvgExits * 10) / 10;

    const xirrVal = roundPercent(latestDaily.xirr ?? 0);
    const pnl = roundEquity(totalEquity - investedCapital);

    // Calc Monthly Return
    let monthlyReturn = 0;
    const prevSnapshot = await prisma.monthlyPortfolioSnapshot.findFirst({
        where: { date: { lt: monthStart } },
        orderBy: { date: 'desc' }
    });
    if (prevSnapshot && prevSnapshot.nav > 0) {
        monthlyReturn = (nav / prevSnapshot.nav) - 1;
    }

    await prisma.monthlyPortfolioSnapshot.upsert({
        where: { date: snapshotDate },
        update: {
             totalEquity: roundEquity(totalEquity),
             nav: roundPrice(nav),
             monthlyReturn: roundPercent(monthlyReturn),
             largeCapPercent: roundPercent(largePct),
             midCapPercent: roundPercent(midPct),
             smallCapPercent: roundPercent(smallPct),
             microCapPercent: roundPercent(microPct),
             nanoCapPercent: roundPercent(nanoPct),
             marketCap: totalMarketCapCr,
             xirr: xirrVal,
             pnl,
             winPercent,
             lossPercent,
             avgHoldingPeriod,
             avgWinnerGain,
             avgLoserLoss,
             exitCount: monthExits,
             avgExitsPerMonth,
             sectorAllocation: JSON.stringify(sectorAllocations)
        },
        create: {
             date: snapshotDate,
             totalEquity: roundEquity(totalEquity),
             nav: roundPrice(nav),
             monthlyReturn: roundPercent(monthlyReturn),
             largeCapPercent: roundPercent(largePct),
             midCapPercent: roundPercent(midPct),
             smallCapPercent: roundPercent(smallPct),
             microCapPercent: roundPercent(microPct),
             nanoCapPercent: roundPercent(nanoPct),
             marketCap: totalMarketCapCr,
             xirr: xirrVal,
             pnl,
             winPercent,
             lossPercent,
             avgHoldingPeriod,
             avgWinnerGain,
             avgLoserLoss,
             exitCount: monthExits,
             avgExitsPerMonth,
             sectorAllocation: JSON.stringify(sectorAllocations)
        }
    });

    try {
        revalidateTag('portfolio-data', { expire: 0 });
        revalidateTag('dashboard-stats', { expire: 0 });
    } catch {
        // Ignore cache invalidation errors outside request context
    }

    financeLogger.info("Monthly Snapshot Captured.");
}

// Get latest portfolio stats for dashboard
async function getLatestPortfolioStatsInternal() {
    const [snapshot, exits] = await Promise.all([
        prisma.weeklyPortfolioSnapshot.findFirst({
            orderBy: { date: 'desc' }
        }),
        getPortfolioExits().catch(() => []),
    ]);

    let winPercent = snapshot?.winPercent || 0;
    let lossPercent = snapshot?.lossPercent || 0;
    let avgWinnerGain = snapshot?.avgWinnerGain || 0;
    let avgLoserLoss = snapshot?.avgLoserLoss || 0;
    let avgHoldingPeriod = snapshot?.avgHoldingPeriod || 0;

    if (exits.length > 0) {
        const wins = exits.filter(e => e.gainLoss > 0);
        const losses = exits.filter(e => e.gainLoss <= 0);
        const total = exits.length;
        winPercent = roundPercent((wins.length / total) * 100);
        lossPercent = roundPercent((losses.length / total) * 100);
        avgWinnerGain = wins.length > 0 ? roundPercent(wins.reduce((s, e) => s + e.changePercent, 0) / wins.length) : 0;
        avgLoserLoss = losses.length > 0 ? roundPercent(losses.reduce((s, e) => s + e.changePercent, 0) / losses.length) : 0;
        avgHoldingPeriod = Math.round((exits.reduce((s, e) => s + e.timeHeld, 0) / total) * 10) / 10;
    }

    return {
        largeCapPercent: snapshot?.largeCapPercent || 0,
        midCapPercent: snapshot?.midCapPercent || 0,
        smallCapPercent: snapshot?.smallCapPercent || 0,
        microCapPercent: snapshot?.microCapPercent || 0,
        nanoCapPercent: snapshot?.nanoCapPercent || 0,
        winPercent,
        lossPercent,
        avgHoldingPeriod,
        avgWinnerGain,
        avgLoserLoss
    };
}

export const getLatestPortfolioStats = unstable_cache(
    getLatestPortfolioStatsInternal,
    ['portfolio-latest-stats'],
    { tags: ['portfolio-data'], revalidate: 300 }
);

// Get dashboard stats (NAV, DD, returns)
async function getDashboardStatsInternal() {
    // Get latest daily snapshot for NAV and DD
    const latestDaily = await prisma.dailyPortfolioSnapshot.findFirst({
        orderBy: { date: 'desc' }
    });

    // Helper to fetch the baseline DailyPortfolioSnapshot for a period start:
    // last snapshot strictly before `startDate`, falling back to first on/after `startDate`.
    const getBaseline = async (startDate: Date) => {
        const prior = await prisma.dailyPortfolioSnapshot.findFirst({
            where: { date: { lt: startDate } },
            orderBy: { date: 'desc' },
            select: { portfolioNAV: true },
        });
        if (prior) return prior;
        return prisma.dailyPortfolioSnapshot.findFirst({
            where: { date: { gte: startDate } },
            orderBy: { date: 'asc' },
            select: { portfolioNAV: true },
        });
    };

    const refYmd = latestDaily ? todayISTYmd(latestDaily.date) : todayISTYmd();
    const [weekBase, monthBase, yearBase] = await Promise.all([
        getBaseline(utcMidnightOfISTDate(getPeriodStartYmd('WTD', refYmd))),
        getBaseline(utcMidnightOfISTDate(getPeriodStartYmd('MTD', refYmd))),
        getBaseline(utcMidnightOfISTDate(getPeriodStartYmd('YTD', refYmd))),
    ]);

    const weekReturn = computePeriodReturnPct(latestDaily?.portfolioNAV, weekBase?.portfolioNAV);
    const monthReturn = computePeriodReturnPct(latestDaily?.portfolioNAV, monthBase?.portfolioNAV);
    const yearReturn = computePeriodReturnPct(latestDaily?.portfolioNAV, yearBase?.portfolioNAV);

    // Calculate 1Y return: from snapshot ~1 year ago
    const oneYearAgo = subYears(new Date(), 1);
    const oneYearSnapshot = await prisma.dailyPortfolioSnapshot.findFirst({
        where: { date: { gte: oneYearAgo } },
        orderBy: { date: 'asc' }
    });

    let oneYearReturn = 0;
    if (oneYearSnapshot && latestDaily && oneYearSnapshot.portfolioNAV > 0) {
        oneYearReturn = ((latestDaily.portfolioNAV / oneYearSnapshot.portfolioNAV) - 1) * 100;
    }

    return {
        currentNAV: latestDaily?.portfolioNAV || 0,
        currentDD: (latestDaily?.drawdown || 0) * 100,
        weekReturn,
        monthReturn,
        yearReturn,
        oneYearReturn
    };
}

export const getDashboardStats = unstable_cache(
    getDashboardStatsInternal,
    ['dashboard-stats'],
    { tags: ['portfolio-data'], revalidate: 300 }
);

/**
 * Capture a holiday snapshot by cloning the previous day's data.
 * Used when the market is closed to avoid unnecessary recalculation.
 */
export async function captureHolidaySnapshot(date: Date = new Date()) {
    const today = todayUTCMidnightForISTDay(date);

    // Check if snapshot already exists for today
    const existing = await prisma.dailyPortfolioSnapshot.findFirst({
        where: { date: today }
    });

    if (existing) {
        financeLogger.info(`[Snapshot] Snapshot for ${format(today, 'yyyy-MM-dd')} already exists. Skipping holiday clone.`);
        return;
    }

    // Get latest available snapshot
    const latest = await prisma.dailyPortfolioSnapshot.findFirst({
        orderBy: { date: 'desc' }
    });

    if (!latest) {
        financeLogger.warn('[Snapshot] No previous snapshot found to clone.');
        return;
    }

    financeLogger.info(`[Snapshot] Cloning snapshot from ${format(latest.date, 'yyyy-MM-dd')} for Holiday/Closed Market (${format(today, 'yyyy-MM-dd')})`);

    // Create new snapshot with same values but today's date
    await prisma.dailyPortfolioSnapshot.create({
        data: {
            date: today,
            totalEquity: latest.totalEquity,
            investedCapital: latest.investedCapital,
            portfolioNAV: latest.portfolioNAV,
            niftyNAV: latest.niftyNAV,
            units: latest.units,

            // Zero out daily changes
            cashflow: 0,
            dailyPnL: 0,
            dailyReturn: 0,

            // Carry over risk metrics
            drawdown: latest.drawdown,
            navMA200: latest.navMA200,
            xirr: latest.xirr,
            cagr: latest.cagr,

            // Carry over index benchmarks
            nifty500Momentum50NAV: latest.nifty500Momentum50NAV,
            niftyMicrocap250NAV: latest.niftyMicrocap250NAV,
            niftyMidcap100NAV: latest.niftyMidcap100NAV,
            niftySmallcap250NAV: latest.niftySmallcap250NAV
        }
    });

    // Expire immediately so the next request sees the new snapshot
    revalidateTag('portfolio-data', { expire: 0 });
    revalidateTag('dashboard-stats', { expire: 0 });
}
