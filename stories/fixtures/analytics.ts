import type { ScreenerRow, ScreenerStats } from '@/app/actions/screener';

const stats: ScreenerStats = {
  total: 2,
  allTotal: 2,
  portfolioCount: 1,
  rankedPortfolioCount: 1,
  rankBuckets: { hold: 1, warning: 0, exit: 0 },
  mcapBreakdown: { large: 1, mid: 0, small: 0, micro: 0, nano: 0 },
  dataDate: '2025-01-01',
};

const held: ScreenerRow = {
  symbol: 'HELD',
  rank: 1,
  companyName: 'Synthetic stock',
  compositeScore: 88,
  avgSharpe: 1,
  beta: 1.5,
  athProximity: 0.97,
  currentPrice: 234,
  aboveDma200Pct: 2,
  dmaSwatches: { above10: true, above20: false, above50: false, above100: true, above200: true },
  medianTurnoverCr: 12,
  marketCapCr: 1000,
  marketCapCategory: 'Large',
  sparklineData: [1, 4, 3, 5],
  circuitBandPct: 20,
  prevRank: 2,
  rankChange: 1,
  inPortfolio: true,
};

export const initialRanks = { stats, rows: [held] };

export async function getScreenerData(tab: string) {
  if (tab === 'portfolio') return initialRanks;
  await new Promise((resolve) => setTimeout(resolve, 750));
  return { stats, rows: [held, { ...held, symbol: 'OTHER', rank: 2, inPortfolio: false }] };
}

export const syncScreener = async () => ({ success: false });
export const getRankHistory = async () => [];
export const getStockCandles = async () => [];
export const getBenchmarkCandlesAction = async () => [];
export const getChartBundle = async () => null;
export const getStockInfo = async () => null;
