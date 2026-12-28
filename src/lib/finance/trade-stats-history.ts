import { format, parseISO, subMonths, subYears } from 'date-fns';

export type StatsModalMetric = 'avgHolding' | 'winLoss';
export type HistoryViewMode = 'cumulative' | 'rolling';
export type HistoryRange = '6M' | '1Y' | 'ALL';

export const ROLLING_WINDOW_SIZE = 10;

export interface ExitPointInput {
  id: string;
  symbol: string;
  sellDate: Date | string;
  gainLoss: number;
  changePercent: number;
  timeHeld: number;
}

export interface TradeStatsHistoryPoint {
  id: string;
  dateStr: string;           // YYYY-MM-DD
  dateLabel: string;         // e.g. "14 Mar 2026"
  shortDate: string;         // e.g. "Mar 26"
  symbol: string;
  tradeHoldDays: number;
  tradeReturnPct: number;
  isWin: boolean;
  tradeIndex: number;        // 1..N
  winsCount: number;
  lossesCount: number;
  cumulativeWinPct: number;
  cumulativeLossPct: number;
  cumulativeAvgHoldDays: number;
  rollingWindowSize: number;
  rollingWinPct: number;
  rollingLossPct: number;
  rollingAvgHoldDays: number;
}

function toDate(value: Date | string): Date {
  if (value instanceof Date) return value;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? new Date(value) : parsed;
}

/**
 * Builds a chronological per-exit history of cumulative and rolling
 * win/loss ratio and average holding period. Matches `livePortfolioStats`
 * in `src/app/actions/queries.ts` (win: gainLoss > 0, loss: gainLoss <= 0).
 */
export function buildTradeStatsHistory(exits: ExitPointInput[]): TradeStatsHistoryPoint[] {
  if (!exits || exits.length === 0) return [];

  const sorted = [...exits].sort(
    (a, b) => toDate(a.sellDate).getTime() - toDate(b.sellDate).getTime()
  );

  let winsCount = 0;
  let lossesCount = 0;
  let totalHoldDays = 0;

  const recentWindow: { isWin: boolean; holdDays: number }[] = [];

  return sorted.map((exit, idx) => {
    const d = toDate(exit.sellDate);
    const isWin = exit.gainLoss > 0;
    const holdDays = exit.timeHeld;

    if (isWin) winsCount += 1;
    else lossesCount += 1;
    totalHoldDays += holdDays;

    const tradeIndex = idx + 1;
    const cumulativeWinPct = (winsCount / tradeIndex) * 100;
    const cumulativeLossPct = (lossesCount / tradeIndex) * 100;
    const cumulativeAvgHoldDays = totalHoldDays / tradeIndex;

    recentWindow.push({ isWin, holdDays });
    if (recentWindow.length > ROLLING_WINDOW_SIZE) {
      recentWindow.shift();
    }
    const wSize = recentWindow.length;
    const wWins = recentWindow.filter(r => r.isWin).length;
    const wHoldSum = recentWindow.reduce((sum, r) => sum + r.holdDays, 0);

    return {
      id: exit.id,
      dateStr: format(d, 'yyyy-MM-dd'),
      dateLabel: format(d, 'd MMM yyyy'),
      shortDate: format(d, 'MMM yy'),
      symbol: exit.symbol,
      tradeHoldDays: holdDays,
      tradeReturnPct: exit.changePercent,
      isWin,
      tradeIndex,
      winsCount,
      lossesCount,
      cumulativeWinPct: Math.round(cumulativeWinPct * 10) / 10,
      cumulativeLossPct: Math.round(cumulativeLossPct * 10) / 10,
      cumulativeAvgHoldDays: Math.round(cumulativeAvgHoldDays * 10) / 10,
      rollingWindowSize: wSize,
      rollingWinPct: Math.round((wWins / wSize) * 1000) / 10,
      rollingLossPct: Math.round(((wSize - wWins) / wSize) * 1000) / 10,
      rollingAvgHoldDays: Math.round((wHoldSum / wSize) * 10) / 10,
    };
  });
}

export function filterHistoryByRange(
  points: TradeStatsHistoryPoint[],
  range: HistoryRange
): TradeStatsHistoryPoint[] {
  if (range === 'ALL' || points.length === 0) return points;
  const now = new Date();
  const cutoff = range === '6M' ? subMonths(now, 6) : subYears(now, 1);
  const cutoffStr = format(cutoff, 'yyyy-MM-dd');
  return points.filter(p => p.dateStr >= cutoffStr);
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}
