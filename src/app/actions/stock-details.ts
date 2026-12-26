'use server';

import { unstable_cache } from 'next/cache';
import { prisma, chunkArray } from '@/lib/db';
import { getInstrumentData, getInstrumentKey, getFullQuotes, getHistoricalCandles } from '@/lib/upstox';
import { isFnOSymbol } from '@/lib/instrument-service';
import { fetchASMList } from '@/lib/nse-api';
import {
  extractIsinFromInstrumentKey,
  getBalanceSheet,
  getCashFlow,
  getCompanyProfile,
  getCompetitors,
  getIncomeStatement,
  getKeyRatios,
  getShareHoldings,
  type CompanyProfileData,
  type CompetitorItem,
  type FinancialStatementData,
  type KeyRatioItem,
  type ShareHoldingPeriod,
  type StatementPeriod,
  type StatementType,
} from '@/lib/upstox/fundamentals';
import { getStockNews, type UpstoxNewsArticle } from '@/lib/upstox/news';
import { PARAMS } from '@/lib/screener/scoring';
import {
  buildHealthChecklist,
  compute52WeekRange,
  computeBenchmarkSeries,
  computeDMALadder,
  computeMarketQuality,
  computeMomentumScorecard,
  computeMultiPeriodQuant,
  computeStockBeta,
  computeTrailingReturns,
  type BenchmarkPoint,
  type DailyCandle,
  type DMALadderItem,
  type HealthCheckItem,
  type MarketQualityMetrics,
  type MultiPeriodQuantItem,
  type ScorecardPillar,
  type TrailingReturnItem,
  type Week52Range,
} from '@/lib/stock-details/metrics';
import { todayISTYmd } from '@/lib/tz';
import { logger } from '@/lib/logger';

const log = logger.scope('StockDetails');

// ── Public Bundle Types ──

export interface PeerStockRow {
  symbol: string;
  companyName: string;
  isin: string | null;
  rank: number | null;
  currentPrice: number | null;
  marketCapCr: number | null;
  marketCapCategory: string | null;
  avgSharpe: number | null;
  athProximity: number | null;
  aboveDma200Pct: number | null;
  beta: number | null;
  medianTurnoverCr: number | null;
  isCurrent: boolean;
}

export interface StockTradeRow {
  id: number;
  date: string; // YYYY-MM-DD
  type: 'BUY' | 'SELL' | string;
  quantity: number;
  price: number;
  value: number;
  orderId: string | null;
  description: string | null;
  splitRatio?: number | null;
}

export interface StockEventItem {
  id: string;
  date: string; // YYYY-MM-DD
  kind: 'DIVIDEND' | 'SPLIT' | 'BONUS' | 'DEMERGER';
  title: string;
  subtitle: string;
  amount?: number;
  dps?: number | null;
  quantity?: number | null;
  fiscalYear?: string;
  ratio?: number;
}

export interface StockPositionSummary {
  status: 'held' | 'exited' | 'none';
  quantity: number;
  avgCost: number;
  invested: number;
  currentValue: number;
  unrealizedPnL: number;
  unrealizedPnLPct: number;
  realizedPnL: number;
  portfolioWeightPct: number | null;
  holdingAgeDays: number | null;
  peakSinceEntry: number | null;
  drawdownSinceEntryPct: number | null;
  trades: StockTradeRow[];
}

export interface StockFundamentalsBundle {
  isin: string;
  profile: CompanyProfileData | null;
  keyRatios: KeyRatioItem[] | null;
  incomeStatement: FinancialStatementData | null;
  shareHoldings: ShareHoldingPeriod[] | null;
  competitors: CompetitorItem[] | null;
  fetchedAt: string;
}

export interface StockDetailsBundle {
  symbol: string;
  companyName: string;
  instrumentKey: string | null;
  isin: string | null;
  exchange: string;
  series: string; // EQ | BE | ...
  isBE: boolean;
  isFnO: boolean;
  sector: string | null;
  marketCapCr: number | null;
  marketCapCategory: string | null;
  amfiRank: number | null;
  amfiPeriod: string | null;

  quote: {
    lastPrice: number;
    previousClose: number | null;
    change: number | null;
    changePercent: number | null;
    open: number | null;
    high: number | null;
    low: number | null;
    vwap: number | null;
    volume: number | null;
    upperCircuitLimit: number | null;
    lowerCircuitLimit: number | null;
    timestamp: string | null;
  };

  ath: {
    price: number;
    date: string;
    awayPct: number;
  } | null;

  week52: Week52Range | null;

  screener: {
    rank: number | null;
    prevRank: number | null;
    rankChange: number | null;
    totalRanked: number;
    compositeScore: number | null;
    avgSharpe: number | null;
    sharpe12m: number | null;
    sharpe6m: number | null;
    sharpe3m: number | null;
    beta: number | null;
    athProximity: number | null;
    aboveDma200Pct: number | null;
    medianTurnoverCr: number | null;
    circuitBandPct: number | null;
    bestRank: number | null;
    avgRank50d: number | null;
    appearances: number;
    t50Pct: number;
    t100Pct: number;
    rankStdDev: number | null;
    computedDate: string | null;
  };

  asmInfo: { type: 'ST' | 'LT'; stage: string; desc: string } | null;

  candles: DailyCandle[];
  candlesSource: 'screener' | 'upstox' | 'none';
  rankHistory: Array<{ date: string; rank: number; compositeScore: number }>;

  trailingReturns: TrailingReturnItem[];
  multiPeriodQuant: MultiPeriodQuantItem[];
  dmaLadder: DMALadderItem[];
  marketQuality: MarketQualityMetrics;
  beta1y: number | null;
  scorecard: ScorecardPillar[];
  healthChecklist: HealthCheckItem[];

  benchmark: {
    '3M': BenchmarkPoint[];
    '6M': BenchmarkPoint[];
    '1Y': BenchmarkPoint[];
  };

  peers: PeerStockRow[];
  events: StockEventItem[];
  position: StockPositionSummary;
}

// ── Fast SSR Critical Path Loader ──

export async function getStockDetailsBundle(rawSymbol: string): Promise<StockDetailsBundle | null> {
  const symbol = decodeURIComponent(rawSymbol || '').trim().toUpperCase();
  if (!symbol || !/^[A-Z0-9&._-]{1,30}$/.test(symbol)) {
    return null;
  }

  // 1. Resolve Upstox instrument metadata first (fast in-memory cache)
  const [instrumentKey, instrumentData] = await Promise.all([
    getInstrumentKey(symbol).catch(() => null),
    getInstrumentData(symbol).catch(() => null),
  ]);

  const isin = instrumentData?.isin || extractIsinFromInstrumentKey(instrumentKey);

  // 2. Parallel DB + Upstox Quote + NSE ASM queries
  const [
    fullQuotes,
    screenerPrices,
    stockAth,
    activeScoreFiltered,
    activeScoreAll,
    totalRankedFiltered,
    rankHistoryRows,
    amfiRow,
    mcapRow,
    sectorRow,
    indexRows,
    transactions,
    corpActions,
    demergers,
    asmList,
    latestSnapshot,
  ] = await Promise.all([
    instrumentKey ? getFullQuotes([instrumentKey]).catch(() => new Map()) : Promise.resolve(new Map()),
    prisma.screenerPrice
      .findMany({
        where: { symbol },
        orderBy: { date: 'desc' },
        take: 1000,
        select: {
          date: true,
          open: true,
          high: true,
          low: true,
          close: true,
          volume: true,
          upperCircuitLimit: true,
          lowerCircuitLimit: true,
        },
      })
      .catch(() => []),
    prisma.stockATH.findUnique({ where: { symbol } }).catch(() => null),
    prisma.momentumScore
      .findFirst({
        where: { symbol, isActive: true, rankType: 'filtered' },
        orderBy: { computedDate: 'desc' },
      })
      .catch(() => null),
    prisma.momentumScore
      .findFirst({
        where: { symbol, isActive: true, rankType: 'all' },
        orderBy: { computedDate: 'desc' },
      })
      .catch(() => null),
    prisma.momentumScore.count({ where: { isActive: true, rankType: 'filtered' } }).catch(() => 0),
    prisma.rankingHistory
      .findMany({
        where: { symbol, rankType: 'filtered' },
        orderBy: { date: 'desc' },
        take: 50,
        select: { date: true, rank: true, compositeScore: true },
      })
      .catch(() => []),
    prisma.aMFIClassification
      .findFirst({
        where: { symbol },
        orderBy: { period: 'desc' },
      })
      .catch(() => null),
    prisma.stockMarketCap.findUnique({ where: { symbol } }).catch(() => null),
    prisma.sectorMapping.findUnique({ where: { symbol } }).catch(() => null),
    prisma.indexHistory
      .findMany({
        where: { symbol: { in: ['NIFTY 50', '^NSEI', 'NIFTY50'] } },
        orderBy: { date: 'desc' },
        take: 320,
        select: { date: true, close: true },
      })
      .catch(() => []),
    prisma.transaction
      .findMany({
        where: { symbol },
        orderBy: { date: 'asc' },
      })
      .catch(() => []),
    prisma.screenerCorporateAction
      .findMany({
        where: { symbol },
        orderBy: { exDate: 'desc' },
      })
      .catch(() => []),
    prisma.screenerDemerger
      .findMany({
        where: { symbol },
        orderBy: { exDate: 'desc' },
      })
      .catch(() => []),
    fetchASMList().catch(() => []),
    prisma.dailyPortfolioSnapshot
      .findFirst({ orderBy: { date: 'desc' }, select: { totalEquity: true } })
      .catch(() => null),
  ]);

  // Verify the stock actually exists somewhere
  const exists =
    Boolean(instrumentKey) ||
    screenerPrices.length > 0 ||
    Boolean(activeScoreFiltered) ||
    Boolean(activeScoreAll) ||
    Boolean(amfiRow) ||
    transactions.length > 0;

  if (!exists) return null;

  // Dividends query (matches symbol OR isin)
  const dividends = await prisma.dividend
    .findMany({
      where: isin ? { OR: [{ symbol }, { isin }] } : { symbol },
      orderBy: { exDate: 'desc' },
    })
    .catch(() => []);

  // 3. Candles: ScreenerPrice (oldest-first) with fallback to Upstox 3Y daily candles
  let candles: DailyCandle[] = screenerPrices
    .slice()
    .reverse()
    .map(p => ({
      date: p.date,
      open: p.open,
      high: p.high,
      low: p.low,
      close: p.close,
      volume: p.volume,
      upperCircuitLimit: p.upperCircuitLimit,
      lowerCircuitLimit: p.lowerCircuitLimit,
    }));
  let candlesSource: StockDetailsBundle['candlesSource'] = candles.length > 0 ? 'screener' : 'none';

  if (candles.length < 10 && instrumentKey) {
    try {
      const toDate = todayISTYmd();
      const fromObj = new Date(toDate + 'T00:00:00Z');
      fromObj.setUTCFullYear(fromObj.getUTCFullYear() - 3);
      const fromDate = fromObj.toISOString().slice(0, 10);
      const res = await getHistoricalCandles(instrumentKey, 'day', fromDate, toDate);
      if (res.candles.length > 0) {
        candles = res.candles
          .map(c => ({
            date: c.timestamp.slice(0, 10),
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume,
          }))
          .sort((a, b) => a.date.localeCompare(b.date));
        candlesSource = 'upstox';
      }
    } catch (err) {
      log.warn(`Fallback Upstox daily candles failed for ${symbol}:`, err);
    }
  }

  // 4. Quote extraction
  const q = instrumentKey
    ? fullQuotes.get(instrumentKey) || fullQuotes.get(instrumentKey.replace(/\|/g, ':'))
    : undefined;
  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : undefined;

  const lastPrice = Number(q?.last_price || lastCandle?.close || activeScoreFiltered?.currentPrice || activeScoreAll?.currentPrice || 0);
  const previousClose = q?.prev_close_price || q?.ohlc?.close || prevCandle?.close || null;
  const change = previousClose && previousClose > 0 && lastPrice > 0 ? lastPrice - previousClose : null;
  const changePercent = change !== null && previousClose && previousClose > 0 ? (change / previousClose) * 100 : null;

  const upperCircuitLimit = q?.upper_circuit_limit ?? lastCandle?.upperCircuitLimit ?? null;
  const lowerCircuitLimit = q?.lower_circuit_limit ?? lastCandle?.lowerCircuitLimit ?? null;

  // 5. Sector Peers (local Turso join — zero extra API calls!)
  const sector = sectorRow?.sector ?? null;
  let peers: PeerStockRow[] = [];
  if (sector) {
    try {
      const peerMappings = await prisma.sectorMapping.findMany({
        where: { sector },
        select: { symbol: true },
        take: 500,
      });
      const peerSymbols = Array.from(new Set(peerMappings.map(p => p.symbol)));
      const chunks = chunkArray(peerSymbols, 400);

      const [peerScores, peerMcaps, peerAmfi] = await Promise.all([
        Promise.all(
          chunks.map(c =>
            prisma.momentumScore.findMany({
              where: { symbol: { in: c }, isActive: true, rankType: 'filtered' },
            })
          )
        ).then(arr => arr.flat()),
        Promise.all(
          chunks.map(c =>
            prisma.stockMarketCap.findMany({
              where: { symbol: { in: c } },
            })
          )
        ).then(arr => arr.flat()),
        Promise.all(
          chunks.map(c =>
            prisma.aMFIClassification.findMany({
              where: { symbol: { in: c } },
              orderBy: { period: 'desc' },
            })
          )
        ).then(arr => arr.flat()),
      ]);

      const scoreMap = new Map(peerScores.map(s => [s.symbol, s]));
      const mcapMap = new Map(peerMcaps.map(m => [m.symbol, m.marketCap]));
      const amfiMap = new Map<string, typeof peerAmfi[number]>();
      for (const a of peerAmfi) {
        if (!amfiMap.has(a.symbol)) amfiMap.set(a.symbol, a);
      }

      const candidateRows: PeerStockRow[] = peerSymbols.map(sym => {
        const s = scoreMap.get(sym);
        const a = amfiMap.get(sym);
        const isin =
          a?.isin ??
          (s?.instrumentKey && s.instrumentKey.includes('|INE')
            ? s.instrumentKey.split('|')[1]
            : null);
        return {
          symbol: sym,
          companyName: s?.companyName ?? a?.companyName ?? sym,
          isin,
          rank: s?.rank ?? null,
          currentPrice: s?.currentPrice ?? null,
          marketCapCr: s?.marketCapCr ?? mcapMap.get(sym) ?? a?.avgMarketCap ?? null,
          marketCapCategory: s?.marketCapCategory ?? a?.category ?? null,
          avgSharpe: s?.avgSharpe ?? null,
          athProximity: s?.athProximity ?? null,
          aboveDma200Pct: s?.aboveDma200Pct ?? null,
          beta: s?.beta ?? null,
          medianTurnoverCr: s?.medianTurnoverCr ?? null,
          isCurrent: sym === symbol,
        };
      });

      // Match screener universe floor (≥ ₹1,500 Cr), ranked first then highest mcap, max 20
      const filtered = candidateRows.filter(
        r => r.isCurrent || (r.marketCapCr !== null && r.marketCapCr >= PARAMS.mcapMinCr)
      );
      filtered.sort((a, b) => {
        if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
        if (a.rank !== null) return -1;
        if (b.rank !== null) return 1;
        return (b.marketCapCr ?? 0) - (a.marketCapCr ?? 0);
      });

      const top = filtered.slice(0, 20);
      if (!top.some(r => r.isCurrent)) {
        const currentRow = filtered.find(r => r.isCurrent);
        if (currentRow) top[top.length - 1] = currentRow;
      }
      peers = top;
    } catch (err) {
      log.warn(`Peers lookup failed for ${symbol}:`, err);
    }
  }

  // 6. Compute quant metrics
  const primaryScore = activeScoreFiltered ?? activeScoreAll;
  const rankHistory = rankHistoryRows.slice().reverse();
  const ranks = rankHistory.map(r => r.rank);
  const rankMean = ranks.length > 0 ? ranks.reduce((a, b) => a + b, 0) / ranks.length : 0;
  const rankStdDev =
    ranks.length > 1
      ? Math.sqrt(ranks.reduce((acc, r) => acc + (r - rankMean) ** 2, 0) / ranks.length)
      : null;

  const indexSeries = indexRows
    .slice()
    .reverse()
    .map(r => ({ date: r.date.toISOString().slice(0, 10), close: r.close }));

  const trailingReturns = computeTrailingReturns(candles);
  const multiPeriodQuant = computeMultiPeriodQuant(candles);
  const dmaLadder = computeDMALadder(candles, lastPrice);
  const week52 = compute52WeekRange(candles, lastPrice);
  const marketQuality = computeMarketQuality(candles, primaryScore?.circuitBandPct ?? null);
  const beta1y = primaryScore?.beta ?? computeStockBeta(candles, indexSeries);

  // ATH
  const maxCandleHigh = candles.reduce((m, c) => (c.high > m ? c.high : m), 0);
  const athPrice = Math.max(stockAth?.ath ?? 0, primaryScore?.ath ?? 0, maxCandleHigh, lastPrice);
  const athDate =
    stockAth && stockAth.ath >= maxCandleHigh && stockAth.ath >= lastPrice
      ? stockAth.athDate
      : candles.find(c => c.high === maxCandleHigh)?.date ?? todayISTYmd();
  const ath =
    athPrice > 0
      ? {
          price: athPrice,
          date: athDate,
          awayPct: lastPrice > 0 ? ((lastPrice - athPrice) / athPrice) * 100 : 0,
        }
      : null;

  const athProximity = ath && lastPrice > 0 ? Math.min(1, lastPrice / ath.price) : primaryScore?.athProximity ?? null;
  const isBE = instrumentData?.instrumentType === 'BE';
  const isFnO = await isFnOSymbol(symbol).catch(() => false);
  const asmMatch = asmList.find(a => a.symbol === symbol) ?? null;

  const sharpe1y = multiPeriodQuant.find(m => m.key === '1Y')?.sharpe ?? null;

  const scorecard = computeMomentumScorecard({
    rank: activeScoreFiltered?.rank ?? null,
    totalRanked: totalRankedFiltered,
    avgSharpe: primaryScore?.avgSharpe ?? null,
    dmaLadder,
    athProximity,
    week52,
    quality: marketQuality,
    t50Pct: activeScoreFiltered?.t50Pct ?? 0,
    rankStdDev,
  });

  const healthChecklist = buildHealthChecklist({
    rank: activeScoreFiltered?.rank ?? null,
    athProximity,
    dmaLadder,
    quality: marketQuality,
    t50Pct: activeScoreFiltered?.t50Pct ?? 0,
    isBE,
    asmInfo: asmMatch,
    sharpe1y,
    beta: beta1y,
  });

  // 7. Personal Position & Trade Ledger
  let qty = 0;
  let invested = 0;
  let realizedPnL = 0;
  let firstActiveBuyDate: Date | null = null;
  const tradeRows: StockTradeRow[] = [];

  for (const t of transactions) {
    const type = t.type.toUpperCase();
    const value = t.quantity * t.price;
    if (type === 'BUY') {
      if (qty <= 0.001) firstActiveBuyDate = t.date;
      qty += t.quantity;
      invested += value;
    } else if (type === 'SELL') {
      if (qty > 0.001) {
        const avgCostAtSell = invested / qty;
        const soldQty = Math.min(qty, t.quantity);
        realizedPnL += (t.price - avgCostAtSell) * soldQty;
        qty -= soldQty;
        invested -= soldQty * avgCostAtSell;
        if (qty <= 0.001) {
          qty = 0;
          invested = 0;
          firstActiveBuyDate = null;
        }
      }
    } else if (type === 'SPLIT' && t.splitRatio && t.splitRatio > 0) {
      qty *= t.splitRatio;
    }

    tradeRows.push({
      id: t.id,
      date: t.date.toISOString().slice(0, 10),
      type,
      quantity: t.quantity,
      price: t.price,
      value,
      orderId: t.orderId ?? null,
      description: t.description ?? null,
      splitRatio: t.splitRatio ?? null,
    });
  }

  const isHeld = qty > 0.001;
  const avgCost = isHeld ? invested / qty : 0;
  const currentValue = isHeld ? qty * lastPrice : 0;
  const unrealizedPnL = isHeld ? currentValue - invested : 0;
  const unrealizedPnLPct = isHeld && invested > 0 ? (unrealizedPnL / invested) * 100 : 0;
  const portfolioWeightPct =
    isHeld && latestSnapshot?.totalEquity && latestSnapshot.totalEquity > 0
      ? (currentValue / latestSnapshot.totalEquity) * 100
      : null;

  let holdingAgeDays: number | null = null;
  let peakSinceEntry: number | null = null;
  let drawdownSinceEntryPct: number | null = null;

  if (isHeld && firstActiveBuyDate) {
    const entryYmd = firstActiveBuyDate.toISOString().slice(0, 10);
    holdingAgeDays = Math.max(0, Math.round((Date.now() - firstActiveBuyDate.getTime()) / 86_400_000));
    let peak = lastPrice;
    for (const c of candles) {
      if (c.date >= entryYmd && c.high > peak) peak = c.high;
    }
    peakSinceEntry = peak;
    drawdownSinceEntryPct = peak > 0 ? ((lastPrice - peak) / peak) * 100 : 0;
  }

  // 8. Unified Events Timeline (Dividends, Splits/Bonuses, Demergers)
  const events: StockEventItem[] = [];
  for (const d of dividends) {
    const date = d.exDate.toISOString().slice(0, 10);
    events.push({
      id: `div-${d.id}`,
      date,
      kind: 'DIVIDEND',
      title: `Dividend · FY ${d.fiscalYear.replace('_', '-')}`,
      subtitle: d.dps ? `₹${d.dps.toFixed(2)} / share` : 'Cash dividend',
      amount: d.amount,
      dps: d.dps,
      quantity: d.quantity,
      fiscalYear: d.fiscalYear,
    });
  }
  for (const ca of corpActions) {
    events.push({
      id: `ca-${ca.id}`,
      date: ca.exDate,
      kind: ca.type.toUpperCase() === 'BONUS' ? 'BONUS' : 'SPLIT',
      title: ca.type.toUpperCase() === 'BONUS' ? 'Bonus Issue' : 'Stock Split',
      subtitle: `Adjustment ratio ${ca.ratio.toFixed(2)}× (${ca.source})`,
      ratio: ca.ratio,
    });
  }
  for (const dm of demergers) {
    events.push({
      id: `dm-${dm.id}`,
      date: dm.exDate,
      kind: 'DEMERGER',
      title: 'Demerger Adjustment',
      subtitle: `Price factor ${dm.ratio.toFixed(4)}× applied`,
      ratio: dm.ratio,
    });
  }
  events.sort((a, b) => b.date.localeCompare(a.date));

  // Live market-cap rank across all NSE stocks from daily bhavcopy StockMarketCap
  // (avoids 6-month-stale AMFI rank).
  const liveMcapRank =
    mcapRow && mcapRow.marketCap > 0
      ? (await prisma.stockMarketCap
          .count({ where: { marketCap: { gt: mcapRow.marketCap } } })
          .catch(() => -1)) + 1
      : null;
  const resolvedMcapRank = liveMcapRank && liveMcapRank > 0 ? liveMcapRank : amfiRow?.rank ?? null;
  const liveCapCategory =
    liveMcapRank && liveMcapRank > 0
      ? liveMcapRank <= 100
        ? 'Large'
        : liveMcapRank <= 250
        ? 'Mid'
        : liveMcapRank <= 500
        ? 'Small'
        : liveMcapRank <= 750
        ? 'Micro'
        : 'Nano'
      : null;

  const marketCapCr =
    mcapRow?.marketCap ?? primaryScore?.marketCapCr ?? amfiRow?.avgMarketCap ?? null;

  return {
    symbol,
    companyName:
      primaryScore?.companyName ??
      amfiRow?.companyName ??
      instrumentData?.name ??
      symbol,
    instrumentKey: instrumentKey ?? null,
    isin: isin ?? null,
    exchange: instrumentData?.exchange ?? 'NSE',
    series: instrumentData?.instrumentType ?? 'EQ',
    isBE,
    isFnO,
    sector,
    marketCapCr,
    marketCapCategory: liveCapCategory ?? primaryScore?.marketCapCategory ?? amfiRow?.category ?? null,
    amfiRank: resolvedMcapRank,
    amfiPeriod: amfiRow?.period ?? null,
    quote: {
      lastPrice,
      previousClose,
      change,
      changePercent,
      open: q?.ohlc?.open ?? lastCandle?.open ?? null,
      high: q?.ohlc?.high ?? lastCandle?.high ?? null,
      low: q?.ohlc?.low ?? lastCandle?.low ?? null,
      vwap: q?.average_price ?? null,
      volume: q?.volume ?? lastCandle?.volume ?? null,
      upperCircuitLimit,
      lowerCircuitLimit,
      timestamp: q?.ohlc?.ts ? new Date(q.ohlc.ts).toISOString() : lastCandle?.date ?? null,
    },
    ath,
    week52,
    screener: {
      rank: activeScoreFiltered?.rank ?? null,
      prevRank: activeScoreFiltered?.prevRank ?? null,
      rankChange:
        activeScoreFiltered?.prevRank && activeScoreFiltered?.rank
          ? activeScoreFiltered.prevRank - activeScoreFiltered.rank
          : null,
      totalRanked: totalRankedFiltered,
      compositeScore: activeScoreFiltered?.compositeScore ?? null,
      avgSharpe: primaryScore?.avgSharpe ?? null,
      sharpe12m: primaryScore?.sharpe12m ?? null,
      sharpe6m: primaryScore?.sharpe6m ?? null,
      sharpe3m: primaryScore?.sharpe3m ?? null,
      beta: beta1y,
      athProximity,
      aboveDma200Pct: primaryScore?.aboveDma200Pct ?? dmaLadder.find(d => d.period === 200)?.distancePct ?? null,
      medianTurnoverCr: primaryScore?.medianTurnoverCr ?? marketQuality.medianTurnover6mCr,
      circuitBandPct: marketQuality.circuitBandPct,
      bestRank: activeScoreFiltered?.bestRank ?? null,
      avgRank50d: activeScoreFiltered?.avgRank50d ?? null,
      appearances: activeScoreFiltered?.appearances ?? 0,
      t50Pct: activeScoreFiltered?.t50Pct ?? 0,
      t100Pct: activeScoreFiltered?.t100Pct ?? 0,
      rankStdDev,
      computedDate: activeScoreFiltered?.computedDate ?? activeScoreAll?.computedDate ?? null,
    },
    asmInfo: asmMatch,
    candles,
    candlesSource,
    rankHistory,
    trailingReturns,
    multiPeriodQuant,
    dmaLadder,
    marketQuality,
    beta1y,
    scorecard,
    healthChecklist,
    benchmark: {
      '3M': computeBenchmarkSeries(candles, indexSeries, 63),
      '6M': computeBenchmarkSeries(candles, indexSeries, 126),
      '1Y': computeBenchmarkSeries(candles, indexSeries, 252),
    },
    peers,
    events,
    position: {
      status: isHeld ? 'held' : tradeRows.length > 0 ? 'exited' : 'none',
      quantity: qty,
      avgCost,
      invested,
      currentValue,
      unrealizedPnL,
      unrealizedPnLPct,
      realizedPnL,
      portfolioWeightPct,
      holdingAgeDays,
      peakSinceEntry,
      drawdownSinceEntryPct,
      trades: tradeRows.slice().reverse(),
    },
  };
}

// ── Lazy Upstox Fundamentals Bundle (called when Fundamentals tab opens) ──

export async function getStockFundamentalsBundle(isin: string): Promise<StockFundamentalsBundle> {
  const cleanIsin = isin.trim().toUpperCase();
  const [profile, keyRatios, incomeStatement, shareHoldings, competitors] = await Promise.all([
    getCompanyProfile(cleanIsin),
    getKeyRatios(cleanIsin),
    getIncomeStatement(cleanIsin, { type: 'consolidated', period: 'quarterly', fs: false }),
    getShareHoldings(cleanIsin),
    getCompetitors(cleanIsin),
  ]);

  return {
    isin: cleanIsin,
    profile,
    keyRatios,
    incomeStatement,
    shareHoldings,
    competitors,
    fetchedAt: new Date().toISOString(),
  };
}

// ── Lazy Statement Loader (called on statement / type / period / fs toggle) ──

export async function getStockStatementAction(
  isin: string,
  statement: 'income' | 'balance' | 'cashflow',
  options: { type: StatementType; period?: StatementPeriod; fs?: boolean }
): Promise<FinancialStatementData | null> {
  const cleanIsin = isin.trim().toUpperCase();
  if (statement === 'income') {
    return getIncomeStatement(cleanIsin, options);
  }
  if (statement === 'balance') {
    return getBalanceSheet(cleanIsin, { type: options.type, fs: options.fs });
  }
  return getCashFlow(cleanIsin, { type: options.type, fs: options.fs });
}

// ── Benchmark Index Daily Closes for Main Chart Comparison ──

export type BenchmarkId = 'NIFTY50' | 'NIFTY_TOTAL_MKT';

const BENCHMARK_KEYS: Record<BenchmarkId, string> = {
  NIFTY50: 'NSE_INDEX|Nifty 50',
  NIFTY_TOTAL_MKT: 'NSE_INDEX|NIFTY TOTAL MKT',
};

const fetchBenchmarkCached = unstable_cache(
  async (id: BenchmarkId, fromDate: string, toDate: string): Promise<Array<{ date: string; close: number }>> => {
    const key = BENCHMARK_KEYS[id];
    // Stay safely within Upstox's 10-year historical candle limit
    const minFromObj = new Date(toDate + 'T00:00:00Z');
    minFromObj.setUTCFullYear(minFromObj.getUTCFullYear() - 9);
    const minFrom = minFromObj.toISOString().slice(0, 10);
    const safeFrom = fromDate < minFrom ? minFrom : fromDate;

    const merged = new Map<string, number>();

    try {
      const res = await getHistoricalCandles(key, 'day', safeFrom, toDate);
      for (const c of res.candles ?? []) {
        const d = c.timestamp.slice(0, 10);
        if (d && Number.isFinite(c.close) && c.close > 0) {
          merged.set(d, c.close);
        }
      }
    } catch (err) {
      log.warn(`Upstox benchmark ${id} failed, falling back to IndexHistory:`, (err as Error).message);
    }

    // Fallback / backfill from Turso IndexHistory for NIFTY50
    if (id === 'NIFTY50' && merged.size < 20) {
      const rows = await prisma.indexHistory.findMany({
        where: {
          symbol: { in: ['NIFTY50', 'NIFTY 50', '^NSEI'] },
          date: { gte: new Date(safeFrom + 'T00:00:00Z') },
        },
        select: { date: true, close: true },
        orderBy: { date: 'asc' },
      });
      for (const r of rows) {
        const d = r.date.toISOString().slice(0, 10);
        if (Number.isFinite(r.close) && r.close > 0) {
          merged.set(d, r.close);
        }
      }
    }

    if (merged.size === 0) {
      throw new Error(`No candles returned for benchmark ${id}`);
    }

    return Array.from(merged.entries())
      .map(([date, close]) => ({ date, close }))
      .sort((a, b) => a.date.localeCompare(b.date));
  },
  ['stock-benchmark-candles-v2'],
  { revalidate: 6 * 60 * 60 }
);

export async function getBenchmarkCandlesAction(
  id: BenchmarkId,
  fromDate: string,
  toDate: string
): Promise<Array<{ date: string; close: number }>> {
  try {
    return await fetchBenchmarkCached(id, fromDate, toDate);
  } catch (err) {
    log.warn(`Benchmark ${id} unavailable:`, (err as Error).message);
    return [];
  }
}

// ── Lazy P/E lookup for Sector Peers (uses cached Upstox key-ratios) ──

function parsePeValue(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = val.replace(/[₹,%]/g, '').replace(/,/g, '').trim();
  const n = Number(cleaned);
  return cleaned !== '' && Number.isFinite(n) ? n : null;
}

export async function getPeerPeRatiosAction(
  peers: Array<{ symbol: string; isin: string | null }>
): Promise<Record<string, number | null>> {
  const result: Record<string, number | null> = {};
  const valid = peers.filter((p): p is { symbol: string; isin: string } => Boolean(p.isin));
  if (valid.length === 0) return result;

  const settled = await Promise.allSettled(
    valid.map(async p => {
      const ratios = await getKeyRatios(p.isin.toUpperCase());
      const pe = ratios?.find(r => /^p\/?e$/i.test(r.name.trim()));
      return [p.symbol, parsePeValue(pe?.company_value)] as const;
    })
  );

  for (const item of settled) {
    if (item.status === 'fulfilled') {
      const [sym, pe] = item.value;
      result[sym] = pe;
    }
  }
  return result;
}

// ── Lazy Upstox News (past 7 days for single instrument) ──

export async function getStockNewsAction(instrumentKey: string): Promise<UpstoxNewsArticle[]> {
  if (!instrumentKey?.trim()) return [];
  try {
    return await getStockNews(instrumentKey.trim(), 10);
  } catch (err) {
    log.warn(`News unavailable for ${instrumentKey}:`, (err as Error).message);
    return [];
  }
}
