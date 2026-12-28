'use server';

import { hybridExit } from '@/lib/screener/hybrid';
import { revalidateTag, unstable_cache } from 'next/cache';
import { prisma, chunkArray } from '@/lib/db';
import { computePortfolioState } from '@/lib/finance/recalculation';
import { PARAMS, computeBetaFromCloses, scoreStock } from '@/lib/screener/scoring';
import { runScreenerPipeline } from '@/lib/screener/pipeline';
import { getAllInstrumentData, getBESymbols } from '@/lib/instrument-service';
import { createJob, completeJob, failJob } from '@/lib/jobs';
import { fetchASMList } from '@/lib/nse-api';

// ── Types ──

export interface ScreenerRow {
  rank: number;
  symbol: string;
  companyName: string;
  compositeScore: number;
  avgSharpe: number;
  beta: number | null;
  athProximity: number;
  currentPrice: number;
  aboveDma200Pct: number;
  dmaSwatches: { above10: boolean; above20: boolean; above50: boolean; above100: boolean; above200: boolean };
  medianTurnoverCr: number;
  marketCapCr: number;
  marketCapCategory: string | null;
  sparklineData: number[];
  circuitBandPct: number | null;
  prevRank: number | null;
  rankChange: number | null;
  inPortfolio: boolean;
  isPreFiltered?: boolean;  // only set for 'all' tab — stock also passes pre-filter
  isUnranked?: boolean;
  hasTrendData?: boolean;
  unrankedReason?: string;
  isBE?: boolean;
  exitSignal?: {
    byRank: boolean;    // rank > 50
    byFilter: boolean;  // unranked and below both trend thresholds
    byAth?: boolean;    // > 25% below ATH (when not relaxed)
    by50Dma: boolean;   // below 50 DMA
    byDrawdownWarn: boolean; // dropped > 20% from post-portfolio addition high (warn)
    byDrawdown: boolean;     // unranked and down more than 25% from peak since entry
    protected: boolean; // last BUY within 14 days (min hold rule)
    isUnranked: boolean; // not in screener universe (e.g. BE category)
    isBE: boolean;       // specifically moved to BE (T+0 settlement) category
    is5PctCircuit?: boolean; // 5% daily circuit limit
    unrankedReason?: string;
    // Signal classification
    signalType: 'green' | 'yellow' | 'red';
  };
  asmInfo?: {
    type: 'ST' | 'LT';
    stage: string;
    desc: string;
  };
  drawdownSinceEntry?: number | null;
  top50Days?: number;
}

export interface ScreenerStats {
  total: number;
  allTotal: number;
  portfolioCount: number;
  rankedPortfolioCount: number;
  rankBuckets: { hold: number; warning: number; exit: number };
  mcapBreakdown: { large: number; mid: number; small: number; micro: number; nano: number };
  dataDate: string | null;
  lastUpdatedAt?: string | null;
  eligibilityUnknown?: boolean;
}

// ── Server Actions ──

// Cached MomentumScore query — revalidated on every sync/pipeline run
const getCachedActiveScores = unstable_cache(
  async (rankType: 'filtered' | 'all') => {
    return prisma.momentumScore.findMany({
      where: { isActive: true, rankType },
      orderBy: { rank: 'asc' },
    });
  },
  ['screener-scores'],
  { revalidate: 3600, tags: ['screener-scores'] },
);


export async function getScreenerData(
  tab: 'all' | 'prefiltered' | 'portfolio' = 'portfolio',
): Promise<{ rows: ScreenerRow[]; stats: ScreenerStats }> {
  // 'prefiltered', 'portfolio' and legacy 'all' now all use the active ranked scores
  const [scores, instruments, asmList, lastUpdatedAt] = await Promise.all([
    getCachedActiveScores('filtered'),
    getBESymbols().catch(() => null),
    fetchASMList().catch(() => []),
    getLastSuccessfulRankUpdate().catch(() => null),
  ]);
  const beSymbols = instruments ?? new Set<string>();

  const asmMap = new Map(asmList.map(item => [item.symbol, item]));

  const peakSinceEntryMap = new Map<string, number>();
  let portfolioSymbols: Set<string>;
  let portfolioNames: Map<string, string>;
  let holdingQty = new Map<string, number>();
  const holdingAgeDays = new Map<string, number>();
  try {
    const engine = await computePortfolioState(new Date());
    const holdings = Array.from(engine.holdings.values()).filter(h => h.qty > 0.01);
    portfolioSymbols = new Set(holdings.map(h => h.symbol));
    portfolioNames = new Map(holdings.map(h => [h.symbol, h.symbol]));
    holdingQty = new Map(holdings.map(h => [h.symbol, h.qty]));

    // Weighted-average holding age and earliest entry date of active holdings
    const now = Date.now();
    const earliestDateMap = new Map<string, Date>();
    for (const [sym, batches] of engine.inventory.entries()) {
      let totalQty = 0, weightedDays = 0;
      const validBatches = batches.filter(b => b.qty > 0);
      for (const b of validBatches) {
        const days = (now - b.date.getTime()) / 86_400_000;
        weightedDays += days * b.qty;
        totalQty += b.qty;
      }
      if (totalQty > 0) holdingAgeDays.set(sym, Math.round(weightedDays / totalQty));

      if (validBatches.length > 0) {
        const earliest = new Date(Math.min(...validBatches.map(b => b.date.getTime())));
        earliestDateMap.set(sym, earliest);
      }
    }

    if (portfolioSymbols.size > 0 && earliestDateMap.size > 0) {
      try {
        // Let SQLite aggregate highs, applying each holding's own entry date.
        const groups = chunkArray(Array.from(earliestDateMap, ([symbol, date]) => ({
          symbol, date: { gte: date.toISOString().slice(0, 10) },
        })));
        const peaks = await Promise.all(groups.map(OR => prisma.screenerPrice.groupBy({
          by: ['symbol'], where: { OR }, _max: { high: true },
        })));
        for (const row of peaks.flat()) {
          if (row._max.high != null) peakSinceEntryMap.set(row.symbol, row._max.high);
        }
      } catch {
        // Leave drawdown unavailable if history cannot be read.
      }
    }
  } catch {
    portfolioSymbols = new Set();
    portfolioNames = new Map();
  }

  if (scores.length === 0 && portfolioSymbols.size === 0) {
    return {
      rows: [],
      stats: {
        total: 0, allTotal: 0, portfolioCount: 0, rankedPortfolioCount: 0,
        rankBuckets: { hold: 0, warning: 0, exit: 0 },
        mcapBreakdown: { large: 0, mid: 0, small: 0, micro: 0, nano: 0 },
        dataDate: null, eligibilityUnknown: !instruments,
      },
    };
  }

  // Compute rank change and top 50 frequency from RankingHistory
  const todayDate = scores[0]?.computedDate ?? null;
  const [prevDayRanks, top50Rows] = await Promise.all([
    loadPrevDayRanksForDisplay(todayDate, 'filtered'),
    prisma.rankingHistory.findMany({
      where: { rankType: 'filtered', rank: { lte: 50 } },
      select: { symbol: true },
    }),
  ]);

  const top50CountMap = new Map<string, number>();
  for (const r of top50Rows) {
    top50CountMap.set(r.symbol, (top50CountMap.get(r.symbol) ?? 0) + 1);
  }

  // Exclude BE and 5% circuit stocks from the ranked universe UNLESS they are in portfolio
  const cleanScores = scores.filter(s => {
    const inPortfolio = portfolioSymbols.has(s.symbol);
    if (inPortfolio) return true;
    const isBE = beSymbols.has(s.symbol) || s.symbol.endsWith('-BE');
    const is5PctCircuit = s.circuitBandPct !== null && s.circuitBandPct !== undefined && s.circuitBandPct < 15;
    return !isBE && !is5PctCircuit;
  });

  const rankedSymbols = new Set<string>();
  const allRows: ScreenerRow[] = cleanScores.map((s, idx) => {
    const cleanRank = idx + 1;
    rankedSymbols.add(s.symbol);
    const inPortfolio = portfolioSymbols.has(s.symbol);
    const prevRank = prevDayRanks.get(s.symbol) ?? null;
    const rankChange = prevRank !== null ? prevRank - cleanRank : null;

    const asm = asmMap.get(s.symbol);

    const peak = peakSinceEntryMap.get(s.symbol);
    const currentPrice = s.currentPrice;
    let drawdownSinceEntry: number | null = null;
    if (peak && currentPrice > 0) {
      const entryPeak = Math.max(peak, currentPrice);
      drawdownSinceEntry = -((1 - (currentPrice / entryPeak)) * 100);
    }

    return {
      rank: cleanRank,
      symbol: s.symbol,
      companyName: s.companyName,
      compositeScore: s.compositeScore,
      avgSharpe: s.avgSharpe,
      beta: s.beta ?? null,
      athProximity: s.athProximity,
      currentPrice: s.currentPrice,
      aboveDma200Pct: s.aboveDma200Pct,
      dmaSwatches: {
        above10: s.aboveDma10,
        above20: s.aboveDma20,
        above50: s.aboveDma50,
        above100: s.aboveDma100,
        above200: s.aboveDma200Pct >= 0,
      },
      medianTurnoverCr: s.medianTurnoverCr,
      marketCapCr: s.marketCapCr,
      marketCapCategory: s.marketCapCategory,
      sparklineData: s.sparklineData ? JSON.parse(s.sparklineData) : [],
      circuitBandPct: s.circuitBandPct ?? null,
      prevRank,
      rankChange,
      inPortfolio,
      isBE: beSymbols.has(s.symbol) || s.symbol.endsWith('-BE'),
      asmInfo: asm ? { type: asm.type, stage: asm.stage, desc: asm.desc } : undefined,
      drawdownSinceEntry,
      top50Days: top50CountMap.get(s.symbol) ?? 0,
    };
  });

  // Unranked portfolio stocks — only for portfolio tab
  if (tab === 'portfolio') {
    const unrankedSyms = Array.from(portfolioSymbols).filter(s => !rankedSymbols.has(s));
    if (unrankedSyms.length > 0) {
      const [prices, athRows, mcapRows, amfiRows, lastScores, instrumentMap, activeAllScores, niftyRows] = await Promise.all([
        prisma.screenerPrice.findMany({
          where: { symbol: { in: unrankedSyms } },
          orderBy: [{ symbol: 'asc' }, { date: 'asc' }],
          select: { symbol: true, date: true, close: true, high: true, volume: true },
        }),
        prisma.stockATH.findMany({ where: { symbol: { in: unrankedSyms } }, select: { symbol: true, ath: true } }),
        prisma.stockMarketCap.findMany({ where: { symbol: { in: unrankedSyms } }, select: { symbol: true, marketCap: true } }),
        prisma.aMFIClassification.findMany({
          where: { symbol: { in: unrankedSyms } },
          orderBy: { period: 'desc' },
          select: { symbol: true, category: true, companyName: true },
        }),
        // Fallback mcap from last known scored entry (use filtered rankings for portfolio context)
        prisma.momentumScore.findMany({
          where: { symbol: { in: unrankedSyms }, rankType: 'filtered' },
          orderBy: [{ computedDate: 'desc' }],
          select: { symbol: true, marketCapCr: true, marketCapCategory: true },
        }),
        instruments ? getAllInstrumentData(unrankedSyms).catch(() => new Map()) : new Map(),
        prisma.momentumScore.findMany({
          where: { symbol: { in: unrankedSyms }, isActive: true, rankType: 'all' },
          select: { symbol: true },
        }),
        prisma.indexHistory.findMany({
          where: { symbol: 'NIFTY50' },
          orderBy: { date: 'asc' },
          select: { date: true, close: true },
        }),
      ]);

      const niftyMap = new Map<string, number>();
      for (const r of niftyRows) {
        const d = new Date(r.date);
        const istDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        niftyMap.set(istDate, r.close);
      }

      const pricesBySymbol = new Map<string, { date: string; close: number; high: number; volume: number }[]>();
      for (const p of prices) {
        let arr = pricesBySymbol.get(p.symbol);
        if (!arr) { arr = []; pricesBySymbol.set(p.symbol, arr); }
        arr.push({ date: p.date, close: p.close, high: p.high, volume: p.volume });
      }
      const athMap = new Map(athRows.map(r => [r.symbol, r.ath]));
      const mcapMap = new Map(mcapRows.map(r => [r.symbol, r.marketCap]));
      const lastScoreMap = new Map<string, { marketCapCr: number; marketCapCategory: string | null }>();
      for (const r of lastScores) {
        if (!lastScoreMap.has(r.symbol)) lastScoreMap.set(r.symbol, r);
      }
      const amfiMap = new Map<string, { category: string; companyName: string }>();
      for (const r of amfiRows) {
        if (!amfiMap.has(r.symbol)) amfiMap.set(r.symbol, { category: r.category, companyName: r.companyName });
      }
      const activeAllSymbols = new Set(activeAllScores.map(r => r.symbol));

      for (const sym of unrankedSyms) {
        const candles = pricesBySymbol.get(sym) || [];
        const closes = candles.map(c => c.close);
        const highs = candles.map(c => c.high);
        const volumes = candles.map(c => c.volume);
        const price = closes.length > 0 ? closes[closes.length - 1] : 0;
        const storedAth = athMap.get(sym);
        const amfi = amfiMap.get(sym);
        const lastScore = lastScoreMap.get(sym);
        const marketCapCr = mcapMap.get(sym) ?? lastScore?.marketCapCr ?? 0;
        const marketCapCategory = amfi?.category ?? lastScore?.marketCapCategory ?? null;

        // Compute Beta relative to NIFTY 50 (1-year lookback)
        let beta: number | null = null;
        if (niftyMap.size > 0 && candles.length >= 21) {
          const alignedStock: number[] = [];
          const alignedBench: number[] = [];
          for (const c of candles) {
            const benchClose = niftyMap.get(c.date);
            if (benchClose != null) {
              alignedStock.push(c.close);
              alignedBench.push(benchClose);
            }
          }
          if (alignedStock.length >= 21) {
            beta = computeBetaFromCloses(alignedStock.slice(-252), alignedBench.slice(-252));
          }
        }

        // Compute Sharpe-based score without hard entry filters (stock is already held)
        const scored = scoreStock(closes, highs, volumes, sym, storedAth, { skipFilters: true, beta });

        const compositeScore = 0; // No cross-sectional score outside the ranked universe.
        const avgSharpe = scored?.avgSharpe ?? 0;
        const ath = scored?.ath ?? (storedAth || price);
        const athProximity = scored?.athProximity ?? (ath > 0 ? price / ath : 0);
        const dma200 = scored?.dma200 ?? null;
        const aboveDma200Pct = scored?.aboveDma200Pct ?? 0;
        const medianTurnoverCr = scored?.medianTurnoverCr ?? 0;
        const dmaSwatches = scored ? {
          above10: scored.aboveDma10,
          above20: scored.aboveDma20,
          above50: scored.aboveDma50,
          above100: scored.aboveDma100,
          above200: scored.aboveDma200Pct >= 0,
        } : {
          above10: false,
          above20: false,
          above50: false,
          above100: false,
          above200: false,
        };

        // Determine specific exclusion reason
        const instData = instrumentMap.get(sym);
        const isBE = instData?.instrumentType === 'BE' || sym.endsWith('-BE');

        let unrankedReason = 'Outside screener universe';
        if (isBE) {
          unrankedReason = 'BE category (Trade-to-Trade)';
        } else if (marketCapCr > 0 && marketCapCr < PARAMS.mcapMinCr) {
          unrankedReason = `Market cap < ₹${PARAMS.mcapMinCr.toLocaleString()} Cr (₹${marketCapCr.toFixed(0)} Cr)`;
        } else if (closes.length < 248) {
          unrankedReason = `Price history < 248 days (${closes.length}/248)`;
        } else if (!scored) {
          unrankedReason = 'Missing price data';
        } else {
          // If in active all ranking but not filtered, determine which filter failed
          if (activeAllSymbols.has(sym)) {
            const failedFilters: string[] = [];
            if (dma200 === null || price < dma200) {
              failedFilters.push('Below 200 DMA');
            }
            if (price < PARAMS.minPrice) {
              failedFilters.push(`Price < ₹${PARAMS.minPrice}`);
            }
            if (athProximity < 0.70) {
              failedFilters.push('> 30% below ATH');
            }
            if (medianTurnoverCr < PARAMS.volumeThresholdCr) {
              failedFilters.push(`Turnover < ₹${PARAMS.volumeThresholdCr} Cr`);
            }
            if (failedFilters.length > 0) {
              unrankedReason = failedFilters.join(', ');
            } else {
              unrankedReason = 'Outside top rankings';
            }
          } else {
            unrankedReason = 'Outside screener universe';
          }
        }

        const asm = asmMap.get(sym);

        const peak = peakSinceEntryMap.get(sym);
        let drawdownSinceEntry: number | null = null;
        if (peak && price > 0) {
          const entryPeak = Math.max(peak, price);
          drawdownSinceEntry = -((1 - (price / entryPeak)) * 100);
        }

        allRows.push({
          rank: 9999,
          symbol: sym,
          companyName: amfi?.companyName || portfolioNames.get(sym) || sym,
          compositeScore,
          avgSharpe,
          beta,
          athProximity,
          currentPrice: price,
          aboveDma200Pct,
          dmaSwatches,
          medianTurnoverCr,
          marketCapCr,
          marketCapCategory,
          sparklineData: closes.slice(-50),
          circuitBandPct: null,
          prevRank: null,
          rankChange: null,
          inPortfolio: true,
          isUnranked: true,
          hasTrendData: dma200 !== null && dma200 > 0,
          unrankedReason,
          isBE,
          asmInfo: asm ? { type: asm.type, stage: asm.stage, desc: asm.desc } : undefined,
          drawdownSinceEntry,
          top50Days: top50CountMap.get(sym) ?? 0,
        });
      }
    }
  }


  // Exit signal detection for portfolio stocks
  const portfolioSymArr = Array.from(portfolioSymbols);
  if (instruments && portfolioSymArr.length > 0) {
    for (const row of allRows) {
      if (!row.inPortfolio) continue;
      const isUnranked = row.isUnranked === true;
      const isBE = row.isBE ?? (isUnranked && (row.unrankedReason?.includes('BE category') ?? false));
      const is5PctCircuit = row.circuitBandPct !== null && row.circuitBandPct !== undefined && row.circuitBandPct < 15;
      const by50Dma = !row.dmaSwatches.above50;
      const { byRank: rankExit, rankWarning, byFilter, byDrawdownWarn, byDrawdown } = hybridExit(
        isUnranked ? null : row.rank,
        row.dmaSwatches.above200,
        row.hasTrendData === false ? 0 : row.athProximity,
        by50Dma,
        row.drawdownSinceEntry,
      );
      const byRank = rankExit || rankWarning;
      if (!isUnranked && !byRank && !byFilter && !by50Dma && !byDrawdownWarn && !isBE && !is5PctCircuit) continue;
      const ageDays     = holdingAgeDays.get(row.symbol) ?? 9999;
      const isProtected = ageDays < 14;

      const signalType = rankExit || byFilter || byDrawdown ? 'red' : 'yellow';
      row.exitSignal = { byRank, byFilter, by50Dma, byDrawdownWarn, byDrawdown, protected: isProtected, isUnranked, isBE, is5PctCircuit, unrankedReason: row.unrankedReason, signalType };
    }
  }

  // Filter rows by tab BEFORE computing stats so signal counts reflect the right set
  let rows: ScreenerRow[];
  switch (tab) {
    case 'portfolio':
      rows = allRows.filter(r => r.inPortfolio);
      break;
    default:
      rows = allRows;
  }

  // Compute stats AFTER exit signals are set so hold/warn/exit counts are correct
  const stats = computeStats(rows, portfolioSymbols.size, cleanScores.length, portfolioSymbols, cleanScores);

  // Mcap breakdown by actual portfolio position value (qty × currentPrice)
  let mcLarge = 0, mcMid = 0, mcSmall = 0, mcMicro = 0, mcNano = 0;
  for (const r of rows) {
    if (!r.inPortfolio || r.currentPrice <= 0) continue;
    const posVal = (holdingQty.get(r.symbol) || 0) * r.currentPrice;
    const cat = r.marketCapCategory?.toLowerCase() || '';
    if (cat.includes('large')) mcLarge += posVal;
    else if (cat.includes('mid')) mcMid += posVal;
    else if (cat.includes('small')) mcSmall += posVal;
    else if (cat.includes('micro')) mcMicro += posVal;
    else if (cat.includes('nano')) mcNano += posVal;
    else if (r.marketCapCategory) mcNano += posVal;
  }
  stats.mcapBreakdown = { large: mcLarge, mid: mcMid, small: mcSmall, micro: mcMicro, nano: mcNano };

  stats.dataDate = todayDate;
  stats.lastUpdatedAt = lastUpdatedAt;
  if (!instruments) {
    stats.eligibilityUnknown = true;
    stats.rankBuckets = { hold: 0, warning: 0, exit: 0 };
  }
  return { rows, stats };
}

// ── Helpers ──

async function getLastSuccessfulRankUpdate(): Promise<string | null> {
  const [lastSuccessCfg, lastRunCfg, lastSyncJob] = await Promise.all([
    prisma.appConfig.findUnique({ where: { key: 'cron.screener.lastSuccess' }, select: { value: true } }),
    prisma.appConfig.findUnique({ where: { key: 'cron.screener.lastRun' }, select: { value: true } }),
    prisma.job.findFirst({
      where: { type: 'screener-sync', status: 'COMPLETED' },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true },
    }),
  ]);

  const candidates: number[] = [];

  if (lastSuccessCfg?.value) {
    const t = Date.parse(lastSuccessCfg.value);
    if (Number.isFinite(t)) candidates.push(t);
  }

  if (lastRunCfg?.value) {
    try {
      const parsed = JSON.parse(lastRunCfg.value) as { success?: boolean; timestamp?: string };
      if (parsed.success !== false && typeof parsed.timestamp === 'string') {
        const t = Date.parse(parsed.timestamp);
        if (Number.isFinite(t)) candidates.push(t);
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  if (lastSyncJob?.updatedAt) {
    const t = lastSyncJob.updatedAt.getTime();
    if (Number.isFinite(t)) candidates.push(t);
  }

  if (candidates.length === 0) return null;
  return new Date(Math.max(...candidates)).toISOString();
}

function computeStats(
  rows: ScreenerRow[],
  portfolioCount: number = 0,
  cleanRankedCount: number = 0,
  portfolioSymbols?: Set<string>,
  cleanScores?: Array<{ symbol: string }>,
): ScreenerStats {
  // Signal bucket counts for portfolio tab (hold/warning/exit)
  let holdCount = 0, warningCount = 0, exitCount = 0;
  for (const r of rows) {
    if (!r.inPortfolio) continue;
    if (r.exitSignal) {
      if (r.exitSignal.protected || r.exitSignal.signalType === 'yellow') warningCount++;
      else exitCount++;
    } else {
      holdCount++;
    }
  }

  const rankedPortfolioCount = cleanScores && portfolioSymbols
    ? cleanScores.filter(s => portfolioSymbols.has(s.symbol)).length
    : 0;

  return {
    total: cleanRankedCount,
    allTotal: cleanRankedCount,
    portfolioCount,
    rankedPortfolioCount,
    rankBuckets: { hold: holdCount, warning: warningCount, exit: exitCount },
    mcapBreakdown: { large: 0, mid: 0, small: 0, micro: 0, nano: 0 },
    dataDate: null,
  };
}

/** Trigger the screener pipeline server-side (used by the Sync button). */
export async function syncScreener(): Promise<{ success: boolean; ranked: number; error?: string; jobId: string }> {
  const job = await createJob('screener-sync', 'Starting...');
  try {
    const txns = await prisma.transaction.findMany({ select: { symbol: true, type: true, quantity: true } });
    const qtyMap = new Map<string, number>();
    for (const t of txns) {
      const q = qtyMap.get(t.symbol) ?? 0;
      qtyMap.set(t.symbol, t.type === 'BUY' ? q + t.quantity : q - t.quantity);
    }
    const portfolioSymbols = new Set([...qtyMap.entries()].filter(([, q]) => q > 0.01).map(([s]) => s));

    const result = await runScreenerPipeline(job.id, portfolioSymbols);
    // detectAndFlushAnomalies is now called inside runScreenerPipeline (before scoring)
    await completeJob(job.id, { ranked: result.ranked });
    revalidateTag('screener-scores', 'max');  // bust cached score rows
    return { success: true, ranked: result.ranked, jobId: job.id };
  } catch (err) {
    await failJob(job.id, (err as Error).message);
    return { success: false, ranked: 0, error: (err as Error).message, jobId: job.id };
  }
}


export async function getRankHistoriesBatch(
  symbols: string[],
  rankType: 'filtered' | 'all',
): Promise<Record<string, { date: string; rank: number; compositeScore: number }[]>> {
  if (symbols.length === 0) return {};
  const rows = await prisma.rankingHistory.findMany({
    where: { symbol: { in: symbols }, rankType },
    orderBy: { date: 'asc' },
    select: { symbol: true, date: true, rank: true, compositeScore: true },
  });
  const result: Record<string, { date: string; rank: number; compositeScore: number }[]> = {};
  for (const r of rows) {
    if (!result[r.symbol]) result[r.symbol] = [];
    result[r.symbol].push({ date: r.date, rank: r.rank, compositeScore: r.compositeScore });
  }
  return result;
}

/**
 * Load the previous trading day's ranks from RankingHistory.
 * Used at read time so rank change is always correct regardless of cron re-runs.
 */
async function loadPrevDayRanksForDisplay(
  todayDate: string | null,
  rankType: string,
): Promise<Map<string, number>> {
  if (!todayDate) return new Map();

  const prevDate = await prisma.rankingHistory.findFirst({
    where: { rankType, date: { lt: todayDate } },
    select: { date: true },
    orderBy: { date: 'desc' },
  });

  if (!prevDate) return new Map();

  const rows = await prisma.rankingHistory.findMany({
    where: { rankType, date: prevDate.date },
    select: { symbol: true, rank: true },
  });

  const map = new Map<string, number>();
  for (const r of rows) map.set(r.symbol, r.rank);
  return map;
}

export async function getRankHistory(
  symbol: string,
  rankType: 'filtered' | 'all' = 'all'
): Promise<{ date: string; rank: number; compositeScore: number }[]> {
  const history = await prisma.rankingHistory.findMany({
    where: { symbol, rankType },
    orderBy: { date: 'asc' },
    select: { date: true, rank: true, compositeScore: true },
  });
  return history;
}

export interface LastCronRun {
  timestamp: string;
  success: boolean;
  date?: string | null;
  scored?: number;
  ranked?: number;
  errors?: string[];
  durationMs?: number;
  details?: string; // crash message
}

/**
 * Get data freshness info for the settings page.
 */
export async function getDataFreshness(): Promise<{
  latestPriceDate: string | null;
  priceCount: number;
  latestRankDate: { filtered: string | null; all: string | null };
  rankCount: { filtered: number; all: number };
  totalPriceDates: number;
  totalRankDates: number;
  lastCronRun: LastCronRun | null;
}> {
  const [latestPrice, latestFilteredRank, latestAllRank, filteredCount, allCount, cronConfig] = await Promise.all([
    prisma.screenerPrice.findFirst({ orderBy: { date: 'desc' }, select: { date: true } }),
    prisma.rankingHistory.findFirst({ where: { rankType: 'filtered' }, orderBy: { date: 'desc' }, select: { date: true } }),
    prisma.rankingHistory.findFirst({ where: { rankType: 'all' }, orderBy: { date: 'desc' }, select: { date: true } }),
    prisma.momentumScore.count({ where: { isActive: true, rankType: 'filtered' } }),
    prisma.momentumScore.count({ where: { isActive: true, rankType: 'all' } }),
    prisma.appConfig.findUnique({ where: { key: 'cron.screener.lastRun' } }),
  ]);

  // Count distinct dates using raw SQL for efficiency
  const [priceDatesResult, rankDatesResult] = await Promise.all([
    prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(DISTINCT date) as count FROM "ScreenerPrice"`,
    prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(DISTINCT date) as count FROM "RankingHistory"`,
  ]);
  const totalPriceDates = priceDatesResult[0]?.count ?? 0;
  const totalRankDates = rankDatesResult[0]?.count ?? 0;

  // Get price count for latest date
  let priceCount = 0;
  if (latestPrice) {
    priceCount = await prisma.screenerPrice.count({ where: { date: latestPrice.date } });
  }

  // Parse last cron run
  let lastCronRun: LastCronRun | null = null;
  if (cronConfig?.value) {
    try {
      lastCronRun = JSON.parse(cronConfig.value) as LastCronRun;
    } catch { /* ignore malformed JSON */ }
  }

  return {
    latestPriceDate: latestPrice?.date ?? null,
    priceCount,
    latestRankDate: {
      filtered: latestFilteredRank?.date ?? null,
      all: latestAllRank?.date ?? null,
    },
    rankCount: { filtered: filteredCount, all: allCount },
    totalPriceDates,
    totalRankDates,
    lastCronRun,
  };
}
