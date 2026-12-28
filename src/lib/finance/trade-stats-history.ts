import { format, parseISO } from 'date-fns';

export type StatsModalMetric = 'avgHolding' | 'winLoss' | 'avgGainLoss';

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
  cumulativeAvgWinnerGain: number;
  cumulativeAvgLoserLoss: number;
}

function toDate(value: Date | string): Date {
  if (value instanceof Date) return value;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? new Date(value) : parsed;
}

/**
 * Builds a chronological per-exit history of cumulative win/loss ratio,
 * average holding period, and average winner/loser return %.
 * Matches `livePortfolioStats` in `src/app/actions/queries.ts`
 * (win: gainLoss > 0, loss: gainLoss <= 0).
 */
export function buildTradeStatsHistory(exits: ExitPointInput[]): TradeStatsHistoryPoint[] {
  if (!exits || exits.length === 0) return [];

  const sorted = [...exits].sort(
    (a, b) => toDate(a.sellDate).getTime() - toDate(b.sellDate).getTime()
  );

  let winsCount = 0;
  let lossesCount = 0;
  let totalHoldDays = 0;
  let winPctSum = 0;
  let lossPctSum = 0;

  return sorted.map((exit, idx) => {
    const d = toDate(exit.sellDate);
    const isWin = exit.gainLoss > 0;
    const holdDays = exit.timeHeld;

    if (isWin) {
      winsCount += 1;
      winPctSum += exit.changePercent;
    } else {
      lossesCount += 1;
      lossPctSum += exit.changePercent;
    }
    totalHoldDays += holdDays;

    const tradeIndex = idx + 1;
    const cumulativeWinPct = (winsCount / tradeIndex) * 100;
    const cumulativeLossPct = (lossesCount / tradeIndex) * 100;
    const cumulativeAvgHoldDays = totalHoldDays / tradeIndex;
    const cumulativeAvgWinnerGain = winsCount > 0 ? winPctSum / winsCount : 0;
    const cumulativeAvgLoserLoss = lossesCount > 0 ? lossPctSum / lossesCount : 0;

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
      cumulativeAvgWinnerGain: Math.round(cumulativeAvgWinnerGain * 10) / 10,
      cumulativeAvgLoserLoss: Math.round(cumulativeAvgLoserLoss * 10) / 10,
    };
  });
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}
