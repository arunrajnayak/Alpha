import { rankBand } from './rank-band';
import { computeBeta, mean, sampleStd, sharpeRatio, type ScoreResult } from './scoring';

export type Bar = { date: string; open: number; high: number; low: number; close: number };

export function passesHybridEntry(bars: Bar[]): boolean {
  let flat = 0, touches = 0;
  let exceeded = false;
  for (let i = Math.max(0, bars.length - 252); i < bars.length; i++) {
    const { open, high, low, close } = bars[i];
    if (open === high && high === low && low === close) flat++;
    if (i > 0 && i >= bars.length - 63 && bars[i - 1].close > 0) {
      const prev = bars[i - 1].close;
      const move = Math.abs((close - prev) / prev) * 100;
      if (move > 5.25) exceeded = true;
      else if (move >= 4.7) touches++;
    }
  }
  return flat <= 25 && (exceeded || touches < 3);
}

// Match the research engine's date alignment, including when a stock misses a session.
export function residualMomentum(bars: Bar[], nifty: ReadonlyMap<string, number>) {
  const stock: number[] = [], market: number[] = [], offsets: number[] = [];
  for (let i = Math.max(1, bars.length - 251); i < bars.length; i++) {
    const indexReturn = nifty.get(bars[i].date);
    const prev = bars[i - 1].close;
    if (indexReturn === undefined || prev <= 0) continue;
    stock.push((bars[i].close - prev) / prev);
    market.push(indexReturn);
    offsets.push(bars.length - 1 - i);
  }
  if (stock.length < 20) return null;
  const beta = computeBeta(stock, market) ?? 0;
  const residuals = stock.map((r, i) => r - beta * market[i]);
  const windowScore = (length: number, skip = 0) => {
    const returns = residuals.filter((_, i) => offsets[i] >= skip && offsets[i] < skip + length);
    if (returns.length < 20) return -Infinity;
    return sampleStd(returns) <= 1e-12 ? 0 : sharpeRatio(returns);
  };
  const residual = [windowScore(251), windowScore(125), windowScore(62, 21)];
  return residual.every(Number.isFinite) ? { beta, residual } : null;
}

export type HybridScore = ScoreResult & { residual: number[] };

// Normalize six independent columns within this ranking universe only.
export function rankHybrid(rows: { symbol: string; score: HybridScore }[]) {
  if (!rows.length) throw new Error('No Hybrid scores. Check NIFTY50 history and eligible price data.');
  const columns = rows.map(({ score: s }) => [s.sharpe12m, s.sharpe6m, s.sharpe3m, ...s.residual]);
  const stats = columns[0].map((_, j) => {
    const values = columns.map(row => row[j]);
    return { avg: mean(values), sd: sampleStd(values) };
  });
  rows.forEach(({ score }, i) => {
    const z = stats.map(({ avg, sd }, j) =>
      sd <= 1e-12 ? 0 : Math.max(-3, Math.min(3, (columns[i][j] - avg) / sd)));
    score.compositeScore = 0.3 * mean(z.slice(0, 3)) + 0.7 * mean(z.slice(3));
  });
  rows.sort((a, b) => b.score.compositeScore - a.score.compositeScore || a.symbol.localeCompare(b.symbol));
}

// Unranked holdings can exit independently on drawdown or failure of both trend checks.
export function hybridExit(rank: number | null, above200: boolean, athProximity: number,
  below50 = false, drawdownPct?: number | null,
) {
  const band = rank === null ? null : rankBand(rank);
  const byDrawdownWarn = drawdownPct != null && drawdownPct < -20;
  const weakTrendExit = band === 'warning' && below50 && byDrawdownWarn;
  return {
    byDrawdownWarn,
    byDrawdown: rank === null && drawdownPct != null && drawdownPct < -25,
    byRank: band === 'exit' || weakTrendExit,
    rankWarning: band === 'warning' && !weakTrendExit,
    byFilter: rank === null && !above200 && athProximity > 0 && athProximity < 0.75,
  };
}
