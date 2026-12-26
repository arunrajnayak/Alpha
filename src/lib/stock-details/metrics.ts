/**
 * Pure quantitative analytics helpers for the Stock Details page (/stock/[symbol]).
 *
 * All candle arrays are expected oldest-first (index 0 = oldest, index N-1 = latest).
 * Reuses statistical primitives from @/lib/screener/scoring so math stays consistent
 * with the momentum screener pipeline.
 */

import {
  buildPrefixSums,
  computeBetaFromCloses,
  computeReturns,
  mean,
  median,
  movingAveragePrefix,
  sampleStd,
  sharpeRatio,
} from '@/lib/screener/scoring';

export interface DailyCandle {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  upperCircuitLimit?: number | null;
  lowerCircuitLimit?: number | null;
}

export interface TrailingReturnItem {
  label: string;
  key: '1W' | '1M' | '3M' | '6M' | '9M' | '1Y' | '12M-1M' | '3Y';
  pct: number | null;
  startDate: string | null;
  endDate: string | null;
  startPrice: number | null;
  endPrice: number | null;
}

export interface MultiPeriodQuantItem {
  label: string;
  key: '1M' | '3M' | '6M' | '9M' | '1Y';
  sharpe: number | null;
  volatilityPct: number | null;
  rsi: number | null;
  positiveDaysPct: number | null;
}

export interface DMALadderItem {
  period: 10 | 20 | 50 | 100 | 200;
  label: string;
  value: number | null;
  above: boolean;
  distancePct: number | null;
}

export interface Week52Range {
  high: number;
  highDate: string;
  low: number;
  lowDate: string;
  awayFromHighPct: number;
  aboveLowPct: number;
  positionPct: number; // 0..100 inside [low, high]
}

export interface MarketQualityMetrics {
  medianTurnover6mCr: number | null;
  medianTurnover1yCr: number | null;
  positiveDays1yPct: number | null;
  upperCircuitHits: { '1M': number; '3M': number; '6M': number; '1Y': number };
  lowerCircuitHits: { '1M': number; '3M': number; '6M': number; '1Y': number };
  circuitBandPct: number | null;
  hasCircuitData: boolean;
}

export interface SelectionStats {
  startIdx: number;
  endIdx: number;
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  absChange: number;
  pctChange: number;
  annualizedCagr: number | null; // null if span < 180 calendar days
  high: number;
  low: number;
  maxDrawdownPct: number; // negative or 0
  tradingDays: number;
  calendarDays: number;
}

export interface BenchmarkPoint {
  date: string;
  stock: number; // Base-100 indexed
  nifty50: number; // Base-100 indexed
  stockRaw: number;
  niftyRaw: number;
}

export interface ScorecardPillar {
  key: 'momentum' | 'trend' | 'proximity' | 'quality' | 'consistency';
  label: string;
  score: number; // 0..10
  maxScore: 10;
  rating: 'Strong' | 'Good' | 'Moderate' | 'Weak';
  detail: string;
}

export interface HealthCheckItem {
  type: 'pro' | 'con' | 'info';
  title: string;
  detail: string;
}

// ── Utility helpers ──

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round(n: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function diffCalendarDays(startYmd: string, endYmd: string): number {
  const s = Date.parse(startYmd.slice(0, 10) + 'T00:00:00Z');
  const e = Date.parse(endYmd.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0;
  return Math.max(0, Math.round((e - s) / 86_400_000));
}

// ── Trailing Returns ──

export function computeTrailingReturns(candles: DailyCandle[]): TrailingReturnItem[] {
  const n = candles.length;
  const last = n > 0 ? candles[n - 1] : null;

  const pctBetween = (
    key: TrailingReturnItem['key'],
    label: string,
    startIdx: number,
    endIdx: number
  ): TrailingReturnItem => {
    if (!last || startIdx < 0 || endIdx <= startIdx || endIdx >= n) {
      return { label, key, pct: null, startDate: null, endDate: null, startPrice: null, endPrice: null };
    }
    const start = candles[startIdx];
    const end = candles[endIdx];
    if (!start || !end || start.close <= 0) {
      return { label, key, pct: null, startDate: null, endDate: null, startPrice: null, endPrice: null };
    }
    return {
      label,
      key,
      pct: ((end.close - start.close) / start.close) * 100,
      startDate: start.date,
      endDate: end.date,
      startPrice: start.close,
      endPrice: end.close,
    };
  };

  const endIdx = n - 1;
  // Calendar-date 3Y lookup so stocks with ~720-755 trading days in 3 calendar years still get 3Y
  const threeYearStartIdx = (() => {
    if (n < 2 || !last) return -1;
    const byTradingDays = endIdx - 756;
    if (byTradingDays >= 0) return byTradingDays;
    const targetMs = Date.parse(last.date + 'T00:00:00Z') - 3 * 365 * 86_400_000;
    const firstMs = Date.parse(candles[0].date + 'T00:00:00Z');
    // Only use when earliest candle is within 30 days of 3 full calendar years ago
    if (firstMs > targetMs + 30 * 86_400_000) return -1;
    const targetYmd = new Date(targetMs).toISOString().slice(0, 10);
    const idx = candles.findIndex(c => c.date >= targetYmd);
    return idx >= 0 ? idx : 0;
  })();

  return [
    pctBetween('1W', '1W', endIdx - 5, endIdx),
    pctBetween('1M', '1M', endIdx - 21, endIdx),
    pctBetween('3M', '3M', endIdx - 63, endIdx),
    pctBetween('6M', '6M', endIdx - 126, endIdx),
    pctBetween('9M', '9M', endIdx - 189, endIdx),
    pctBetween('1Y', '1Y', endIdx - 252, endIdx),
    // Academic skip-month momentum: 12M ago to 1M ago
    pctBetween('12M-1M', '12M-1M', endIdx - 252, endIdx - 21),
    pctBetween('3Y', '3Y', threeYearStartIdx, endIdx),
  ];
}

// ── Wilder RSI ──

/**
 * Compute Wilder's Relative Strength Index over the given lookback period.
 * Returns null if insufficient candles or non-finite result.
 */
export function computeWilderRSI(closes: number[], period: number): number | null {
  if (closes.length < period + 1) return null;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff >= 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

// ── Multi-period Sharpe, Volatility, RSI & Positive Days ──

export function computeMultiPeriodQuant(candles: DailyCandle[]): MultiPeriodQuantItem[] {
  const closes = candles.map(c => c.close);
  const n = closes.length;
  const skipDays = 21;

  const periods: Array<{ key: MultiPeriodQuantItem['key']; label: string; days: number; skip1m?: boolean }> = [
    { key: '1M', label: '1M', days: 21 },
    { key: '3M', label: '3M', days: 63, skip1m: true },
    { key: '6M', label: '6M', days: 126 },
    { key: '9M', label: '9M', days: 189 },
    { key: '1Y', label: '1Y', days: 252 },
  ];

  return periods.map(({ key, label, days, skip1m }) => {
    const endIdx = skip1m ? n - 1 - skipDays : n - 1;
    const startIdx = Math.max(0, endIdx - days + 1);
    const slice = endIdx >= 0 && endIdx > startIdx ? closes.slice(startIdx, endIdx + 1) : [];

    // Raw unskipped slice for volatility / RSI / positive days
    const rawSlice = n >= days ? closes.slice(n - days) : n > 20 ? closes.slice(0) : [];
    const rawReturns = rawSlice.length > 1 ? computeReturns(rawSlice) : [];

    const sReturns = slice.length > 1 ? computeReturns(slice) : [];
    const rawSharpe = sReturns.length >= 20 ? sharpeRatio(sReturns) : null;
    const sharpe = rawSharpe !== null && Number.isFinite(rawSharpe) ? rawSharpe : null;

    const vol =
      rawReturns.length >= 15
        ? sampleStd(rawReturns) * Math.sqrt(252) * 100
        : null;

    const rsi = computeWilderRSI(closes, Math.min(days, n - 1));
    const hasEnoughForRsi = n >= days + 1;

    const posCount = rawReturns.filter(r => r > 0).length;
    const positiveDaysPct = rawReturns.length >= 15 ? (posCount / rawReturns.length) * 100 : null;

    return {
      key,
      label,
      sharpe,
      volatilityPct: vol !== null && Number.isFinite(vol) ? vol : null,
      rsi: hasEnoughForRsi && rsi !== null && Number.isFinite(rsi) ? rsi : null,
      positiveDaysPct,
    };
  });
}

// ── DMA Ladder ──

export function computeDMALadder(candles: DailyCandle[], livePrice?: number | null): DMALadderItem[] {
  const closes = candles.map(c => c.close);
  const n = closes.length;
  const price = livePrice && livePrice > 0 ? livePrice : n > 0 ? closes[n - 1] : 0;
  const prefix = buildPrefixSums(closes);
  const periods: Array<10 | 20 | 50 | 100 | 200> = [10, 20, 50, 100, 200];

  return periods.map(period => {
    const val = n >= period ? movingAveragePrefix(prefix, n - 1, period) : null;
    const distancePct = val && val > 0 && price > 0 ? ((price - val) / val) * 100 : null;
    return {
      period,
      label: `${period} DMA`,
      value: val,
      above: val !== null && price >= val,
      distancePct,
    };
  });
}

// ── 52-Week Range ──

export function compute52WeekRange(candles: DailyCandle[], livePrice?: number | null): Week52Range | null {
  if (candles.length === 0) return null;
  const window = candles.slice(-252);
  let high = -Infinity;
  let highDate = window[0].date;
  let low = Infinity;
  let lowDate = window[0].date;

  for (const c of window) {
    if (c.high > high) {
      high = c.high;
      highDate = c.date;
    }
    if (c.low > 0 && c.low < low) {
      low = c.low;
      lowDate = c.date;
    }
  }

  if (livePrice && livePrice > 0) {
    if (livePrice > high) {
      high = livePrice;
      highDate = candles[candles.length - 1].date;
    }
    if (livePrice < low) {
      low = livePrice;
      lowDate = candles[candles.length - 1].date;
    }
  }

  if (!Number.isFinite(high) || !Number.isFinite(low) || high <= 0) return null;
  const current = livePrice && livePrice > 0 ? livePrice : candles[candles.length - 1].close;
  const awayFromHighPct = ((current - high) / high) * 100; // <= 0
  const aboveLowPct = low > 0 ? ((current - low) / low) * 100 : 0;
  const positionPct = high > low ? clamp(((current - low) / (high - low)) * 100, 0, 100) : 50;

  return { high, highDate, low, lowDate, awayFromHighPct, aboveLowPct, positionPct };
}

// ── Market Quality & Circuit Hits ──

export function computeMarketQuality(
  candles: DailyCandle[],
  fallbackCircuitBandPct?: number | null
): MarketQualityMetrics {
  const n = candles.length;
  const turnoverCr = (slice: DailyCandle[]) =>
    slice.length >= 10 ? median(slice.map(c => (c.close * c.volume) / 1e7)) : null;

  const medianTurnover6mCr = turnoverCr(candles.slice(-126));
  const medianTurnover1yCr = turnoverCr(candles.slice(-252));

  const yearCloses = candles.slice(-252).map(c => c.close);
  const yearReturns = yearCloses.length > 1 ? computeReturns(yearCloses) : [];
  const positiveDays1yPct =
    yearReturns.length >= 20 ? (yearReturns.filter(r => r > 0).length / yearReturns.length) * 100 : null;

  let hasCircuitData = false;
  const countCircuits = (days: number) => {
    const start = Math.max(1, n - days);
    let upper = 0;
    let lower = 0;
    for (let i = start; i < n; i++) {
      const prev = candles[i - 1];
      const curr = candles[i];
      const ucl = prev.upperCircuitLimit ?? curr.upperCircuitLimit;
      const lcl = prev.lowerCircuitLimit ?? curr.lowerCircuitLimit;
      if (ucl && ucl > 0) {
        hasCircuitData = true;
        if (curr.close >= ucl * 0.998) upper++;
      }
      if (lcl && lcl > 0) {
        hasCircuitData = true;
        if (curr.close <= lcl * 1.002) lower++;
      }
    }
    return { upper, lower };
  };

  const c1m = countCircuits(21);
  const c3m = countCircuits(63);
  const c6m = countCircuits(126);
  const c1y = countCircuits(252);

  let circuitBandPct = fallbackCircuitBandPct ?? null;
  if (circuitBandPct === null && n >= 2) {
    const latest = candles[n - 1];
    const prev = candles[n - 2];
    if (latest.upperCircuitLimit && prev.close > 0) {
      const rawBand = ((latest.upperCircuitLimit - prev.close) / prev.close) * 100;
      if (rawBand > 0 && rawBand <= 25) {
        // Snap to standard NSE bands (2, 5, 10, 20)
        if (rawBand <= 3.5) circuitBandPct = 2;
        else if (rawBand <= 7.5) circuitBandPct = 5;
        else if (rawBand <= 14) circuitBandPct = 10;
        else circuitBandPct = 20;
      }
    }
  }

  return {
    medianTurnover6mCr,
    medianTurnover1yCr,
    positiveDays1yPct,
    upperCircuitHits: { '1M': c1m.upper, '3M': c3m.upper, '6M': c6m.upper, '1Y': c1y.upper },
    lowerCircuitHits: { '1M': c1m.lower, '3M': c3m.lower, '6M': c6m.lower, '1Y': c1y.lower },
    circuitBandPct,
    hasCircuitData,
  };
}

// ── Drag-to-Select Range Return Stats ──

export function computeSelectionStats(
  points: Array<{ date: string; close: number; high?: number; low?: number }>,
  rawStartIdx: number,
  rawEndIdx: number
): SelectionStats | null {
  if (points.length === 0) return null;
  const startIdx = clamp(Math.min(rawStartIdx, rawEndIdx), 0, points.length - 1);
  const endIdx = clamp(Math.max(rawStartIdx, rawEndIdx), 0, points.length - 1);
  if (endIdx <= startIdx) return null;

  const start = points[startIdx];
  const end = points[endIdx];
  if (!start || !end || start.close <= 0) return null;

  const absChange = end.close - start.close;
  const pctChange = (absChange / start.close) * 100;
  const calendarDays = diffCalendarDays(start.date, end.date);
  const annualizedCagr =
    calendarDays > 370 && end.close > 0
      ? (Math.pow(end.close / start.close, 365 / calendarDays) - 1) * 100
      : null;

  let high = -Infinity;
  let low = Infinity;
  let peak = start.close;
  let maxDrawdownPct = 0;

  for (let i = startIdx; i <= endIdx; i++) {
    const p = points[i];
    const h = p.high && p.high > 0 ? p.high : p.close;
    const l = p.low && p.low > 0 ? p.low : p.close;
    if (h > high) high = h;
    if (l < low) low = l;
    if (p.close > peak) peak = p.close;
    if (peak > 0) {
      const dd = ((p.close - peak) / peak) * 100;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;
    }
  }

  return {
    startIdx,
    endIdx,
    startDate: start.date,
    endDate: end.date,
    startPrice: start.close,
    endPrice: end.close,
    absChange,
    pctChange,
    annualizedCagr,
    high: Number.isFinite(high) ? high : end.close,
    low: Number.isFinite(low) ? low : end.close,
    maxDrawdownPct,
    tradingDays: endIdx - startIdx,
    calendarDays,
  };
}

// ── Beta vs NIFTY 50 ──

export function computeStockBeta(
  candles: DailyCandle[],
  indexSeries: Array<{ date: string; close: number }>
): number | null {
  if (candles.length < 25 || indexSeries.length < 25) return null;
  const idxMap = new Map(indexSeries.map(p => [p.date.slice(0, 10), p.close]));
  const stockCloses: number[] = [];
  const benchCloses: number[] = [];
  for (const c of candles.slice(-252)) {
    const b = idxMap.get(c.date.slice(0, 10));
    if (b && b > 0 && c.close > 0) {
      stockCloses.push(c.close);
      benchCloses.push(b);
    }
  }
  return computeBetaFromCloses(stockCloses, benchCloses);
}

// ── Benchmark Comparison Series (Base-100) ──

export function computeBenchmarkSeries(
  candles: DailyCandle[],
  indexSeries: Array<{ date: string; close: number }>,
  lookbackDays: number
): BenchmarkPoint[] {
  const idxMap = new Map(indexSeries.map(p => [p.date.slice(0, 10), p.close]));
  const aligned: Array<{ date: string; s: number; b: number }> = [];

  for (const c of candles.slice(-lookbackDays)) {
    const b = idxMap.get(c.date.slice(0, 10));
    if (b && b > 0 && c.close > 0) {
      aligned.push({ date: c.date.slice(0, 10), s: c.close, b });
    }
  }

  if (aligned.length < 2) return [];
  const s0 = aligned[0].s;
  const b0 = aligned[0].b;

  return aligned.map(p => ({
    date: p.date,
    stock: round((p.s / s0) * 100, 2),
    nifty50: round((p.b / b0) * 100, 2),
    stockRaw: p.s,
    niftyRaw: p.b,
  }));
}

// ── Momentum Scorecard (0–10 per pillar) ──

function ratingFromScore(score: number): ScorecardPillar['rating'] {
  if (score >= 8) return 'Strong';
  if (score >= 6) return 'Good';
  if (score >= 4) return 'Moderate';
  return 'Weak';
}

export interface ScorecardInput {
  rank: number | null;
  totalRanked: number;
  avgSharpe: number | null;
  dmaLadder: DMALadderItem[];
  athProximity: number | null; // 0..1
  week52: Week52Range | null;
  quality: MarketQualityMetrics;
  t50Pct: number; // 0..100
  rankStdDev: number | null;
}

export function computeMomentumScorecard(input: ScorecardInput): ScorecardPillar[] {
  // 1. Momentum (0-10)
  let momentumScore = 5;
  let momentumDetail = 'Unranked in active screener';
  if (input.rank !== null && input.totalRanked > 0) {
    const pctile = clamp(1 - (input.rank - 1) / Math.max(1, input.totalRanked), 0, 1);
    momentumScore = clamp(round(pctile * 10, 1), 0.5, 10);
    momentumDetail = `Rank #${input.rank} of ${input.totalRanked}`;
  } else if (input.avgSharpe !== null) {
    momentumScore = clamp(round((input.avgSharpe + 0.5) * 3.5, 1), 0, 10);
    momentumDetail = `Avg Sharpe ${input.avgSharpe.toFixed(2)}`;
  }

  // 2. Trend (DMA stack alignment + distance above 200 DMA)
  const validDmas = input.dmaLadder.filter(d => d.value !== null);
  const aboveCount = validDmas.filter(d => d.above).length;
  const dma200 = input.dmaLadder.find(d => d.period === 200);
  const stackScore = validDmas.length > 0 ? (aboveCount / validDmas.length) * 7.5 : 4;
  const bonus200 = dma200?.distancePct !== null && dma200?.distancePct !== undefined
    ? clamp(dma200.distancePct / 20, -2, 2.5)
    : 0;
  const trendScore = clamp(round(stackScore + bonus200, 1), 0, 10);
  const trendDetail = `Above ${aboveCount}/${validDmas.length || 5} key DMAs`;

  // 3. Proximity (ATH & 52W High closeness)
  const athPct = input.athProximity !== null ? clamp(input.athProximity, 0, 1) : null;
  const w52Pct = input.week52 ? clamp(1 + input.week52.awayFromHighPct / 100, 0, 1) : null;
  let proximityScore = 5;
  let proximityDetail = 'Insufficient high history';
  if (athPct !== null || w52Pct !== null) {
    const blended = athPct !== null && w52Pct !== null ? athPct * 0.6 + w52Pct * 0.4 : (athPct ?? w52Pct ?? 0.5);
    // Score 10 at 0% off high, ~5 at 25% off high, ~0 at 50%+ off high
    proximityScore = clamp(round(10 - (1 - blended) * 20, 1), 0, 10);
    const away = (1 - (athPct ?? w52Pct ?? 0)) * 100;
    proximityDetail = `${away.toFixed(1)}% below ${athPct !== null ? 'ATH' : '52W High'}`;
  }

  // 4. Quality & Liquidity
  const turnover = input.quality.medianTurnover6mCr ?? 0;
  const liqScore = turnover >= 50 ? 4 : turnover >= 15 ? 3.5 : turnover >= 5 ? 3 : turnover >= 1 ? 2 : 0.8;
  const band = input.quality.circuitBandPct;
  const bandScore = band === 20 ? 3 : band === 10 ? 2.2 : band === 5 ? 0.8 : band === 2 ? 0 : 2;
  const posDays = input.quality.positiveDays1yPct ?? 50;
  const posScore = clamp(((posDays - 40) / 20) * 3, 0, 3);
  const qualityScore = clamp(round(liqScore + bandScore + posScore, 1), 0, 10);
  const qualityDetail = turnover > 0 ? `₹${turnover.toFixed(1)} Cr/d median` : 'Liquidity data pending';

  // 5. Consistency
  let consistencyScore = clamp(round((input.t50Pct / 100) * 7, 1), 0, 7);
  if (input.rankStdDev !== null) {
    consistencyScore = clamp(round(consistencyScore + clamp(3 - input.rankStdDev / 15, 0, 3), 1), 0, 10);
  }
  const consistencyDetail = input.t50Pct > 0 ? `${Math.round(input.t50Pct)}% of 50d in Top 50` : 'Not consistently in Top 50';

  return [
    { key: 'momentum', label: 'Momentum', score: momentumScore, maxScore: 10, rating: ratingFromScore(momentumScore), detail: momentumDetail },
    { key: 'trend', label: 'Trend', score: trendScore, maxScore: 10, rating: ratingFromScore(trendScore), detail: trendDetail },
    { key: 'proximity', label: 'High Proximity', score: proximityScore, maxScore: 10, rating: ratingFromScore(proximityScore), detail: proximityDetail },
    { key: 'quality', label: 'Quality & Liquidity', score: qualityScore, maxScore: 10, rating: ratingFromScore(qualityScore), detail: qualityDetail },
    { key: 'consistency', label: 'Consistency', score: consistencyScore, maxScore: 10, rating: ratingFromScore(consistencyScore), detail: consistencyDetail },
  ];
}

// ── Automated Pros & Cons Checklist ──

export function buildHealthChecklist(input: {
  rank: number | null;
  athProximity: number | null;
  dmaLadder: DMALadderItem[];
  quality: MarketQualityMetrics;
  t50Pct: number;
  isBE: boolean;
  asmInfo?: { type: string; stage: string; desc: string } | null;
  sharpe1y?: number | null;
  beta?: number | null;
}): HealthCheckItem[] {
  const items: HealthCheckItem[] = [];

  if (input.isBE) {
    items.push({ type: 'con', title: 'Trade-to-Trade (BE) Series', detail: 'Intraday netting disallowed; delivery-only settlement increases friction.' });
  }
  if (input.asmInfo) {
    items.push({ type: 'con', title: `ASM ${input.asmInfo.type} Stage ${input.asmInfo.stage}`, detail: input.asmInfo.desc });
  }
  if (input.quality.circuitBandPct !== null && input.quality.circuitBandPct <= 5) {
    items.push({ type: 'con', title: `Tight ${input.quality.circuitBandPct}% Circuit Band`, detail: 'Higher exit liquidity risk during sharp market drawdowns.' });
  }

  if (input.rank !== null) {
    if (input.rank <= 50) {
      items.push({ type: 'pro', title: `Top-50 Momentum Leader (#${input.rank})`, detail: 'Ranks inside the active hold zone across the screened universe.' });
    } else if (input.rank <= 75) {
      items.push({ type: 'info', title: `Warning Rank Zone (#${input.rank})`, detail: 'Outside Top 50 but within the buffer band (51–75).' });
    } else {
      items.push({ type: 'con', title: `Weak Relative Rank (#${input.rank})`, detail: 'Below the #75 momentum exit threshold.' });
    }
  }

  if (input.athProximity !== null) {
    const away = (1 - input.athProximity) * 100;
    if (away <= 10) {
      items.push({ type: 'pro', title: `Near All-Time High (-${away.toFixed(1)}%)`, detail: 'Strong overhead-supply-free breakout posture.' });
    } else if (away > 30) {
      items.push({ type: 'con', title: `Deep Below ATH (-${away.toFixed(1)}%)`, detail: 'Exceeds the 30% ATH proximity entry filter.' });
    }
  }

  const validDmas = input.dmaLadder.filter(d => d.value !== null);
  const aboveDmas = validDmas.filter(d => d.above).length;
  const dma200 = input.dmaLadder.find(d => d.period === 200);
  if (validDmas.length >= 4 && aboveDmas === validDmas.length) {
    items.push({ type: 'pro', title: 'Bullish Full DMA Stack', detail: `Trading above all ${validDmas.length} tracked moving averages (10–200 DMA).` });
  } else if (dma200 && dma200.value !== null && !dma200.above) {
    items.push({ type: 'con', title: 'Below 200 DMA', detail: `${Math.abs(dma200.distancePct ?? 0).toFixed(1)}% below long-term trend average.` });
  }

  if (input.quality.medianTurnover6mCr !== null) {
    if (input.quality.medianTurnover6mCr >= 10) {
      items.push({ type: 'pro', title: 'Strong Daily Liquidity', detail: `₹${input.quality.medianTurnover6mCr.toFixed(1)} Cr median turnover over last 6 months.` });
    } else if (input.quality.medianTurnover6mCr < 1) {
      items.push({ type: 'con', title: 'Low Liquidity', detail: `₹${input.quality.medianTurnover6mCr.toFixed(2)} Cr/day median turnover (< ₹1 Cr filter).` });
    }
  }

  if (input.t50Pct >= 70) {
    items.push({ type: 'pro', title: 'Consistent Top-50 Persistence', detail: `Spent ${Math.round(input.t50Pct)}% of the last 50 trading days in Top 50.` });
  }

  if (input.sharpe1y !== null && input.sharpe1y !== undefined && input.sharpe1y >= 1.5) {
    items.push({ type: 'pro', title: 'Superior Risk-Adjusted Return', detail: `1Y annualized Sharpe ratio of ${input.sharpe1y.toFixed(2)}.` });
  }

  if (input.beta !== null && input.beta !== undefined && input.beta > 1.6) {
    items.push({ type: 'info', title: `High Beta (${input.beta.toFixed(2)})`, detail: 'Moves significantly more than Nifty 50 in both directions.' });
  }

  return items;
}

export function computeAverage(values: number[]): number | null {
  if (values.length === 0) return null;
  return mean(values);
}
