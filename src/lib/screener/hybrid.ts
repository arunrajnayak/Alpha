import { rankBand } from './rank-band';
import { computeBeta, mean, sampleStd, sharpeRatio, type ScoreResult } from './scoring';

export type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  // Post-close Upstox limits published on this bar's date (effective next trading session).
  upperCircuitLimit?: number | null;
  lowerCircuitLimit?: number | null;
};

const NSE_CIRCUIT_BANDS = [2, 5, 10, 20] as const;
const MAX_CIRCUIT_HITS_252 = 25;
const MIN_RESIDUAL_BETA = -0.5;
const MAX_RESIDUAL_BETA = 2.5;

/**
 * Count sessions in the last 252 trading days that appear locked or hit an upper/lower
 * circuit:
 *   1. Full-day single-price C2C (O=H=L=C) always counts.
 *   2. When the prior session has persisted exchange circuit limits
 *      (`upperCircuitLimit`/`lowerCircuitLimit`, effective for this session),
 *      counts exact intraday touches (`high >= prevUC - tickTol` or `low <= prevLC + tickTol`).
 *   3. Otherwise (historical rows without stored limits), falls back to sessions closing
 *      locked at high/low on the stock's trailing 63-day inferred NSE band.
 */
export function countCircuitHits(bars: Bar[]): number {
  const n = bars.length;
  const start = Math.max(0, n - 252);
  const upMoves = new Array<number>(n).fill(0);
  const dnMoves = new Array<number>(n).fill(0);
  const maxMoves = new Array<number>(n).fill(0);

  for (let i = Math.max(1, start - 62); i < n; i++) {
    const prev = bars[i - 1].close;
    if (prev > 0) {
      upMoves[i] = ((bars[i].high - prev) / prev) * 100;
      dnMoves[i] = ((prev - bars[i].low) / prev) * 100;
      maxMoves[i] = Math.max(Math.abs(upMoves[i]), Math.abs(dnMoves[i]));
    }
  }

  let hits = 0;
  for (let i = start; i < n; i++) {
    const { open, high, low, close } = bars[i];
    if (open === high && high === low && low === close) {
      hits++;
      continue;
    }
    if (i === 0) continue;

    // Priority: exact persisted exchange circuit limits published at prior close.
    const prevUC = bars[i - 1].upperCircuitLimit;
    const prevLC = bars[i - 1].lowerCircuitLimit;
    if (prevUC != null && prevUC > 0 && prevLC != null && prevLC > 0 && prevUC >= prevLC) {
      const prevMid = (prevUC + prevLC) / 2;
      // Guard against stale limits across an unadjusted corporate action / split.
      if (prevMid > 0 && Math.abs(close - prevMid) / prevMid <= 0.25) {
        const tickTol = Math.max(0.05, close * 0.0005);
        if (high >= prevUC - tickTol || low <= prevLC + tickTol) {
          hits++;
        }
        continue;
      }
    }

    if (bars[i - 1].close <= 0 || high <= low) continue;

    // Infer the tightest NSE band containing all moves over the trailing 63 sessions
    // so quiet 20%-band stocks are not misclassified as 5%/10%-band stocks.
    let maxMv = 0;
    for (let j = Math.max(1, i - 62); j <= i; j++) {
      if (maxMoves[j] > maxMv) maxMv = maxMoves[j];
    }
    let infBand = 20;
    for (const band of NSE_CIRCUIT_BANDS) {
      if (maxMv <= band + 0.35) {
        infBand = band;
        break;
      }
    }
    const tol = infBand >= 10 ? 0.35 : 0.25;
    const priceTol = close * 0.0005;
    const lockedAtUpper = Math.abs(high - close) <= priceTol && Math.abs(upMoves[i] - infBand) <= tol;
    const lockedAtLower = Math.abs(close - low) <= priceTol && Math.abs(dnMoves[i] - infBand) <= tol;
    if (lockedAtUpper || lockedAtLower) hits++;
  }
  return hits;
}

export function passesHybridEntry(bars: Bar[]): boolean {
  let touches = 0;
  let exceeded = false;
  for (let i = Math.max(1, bars.length - 63); i < bars.length; i++) {
    const prev = bars[i - 1].close;
    if (prev <= 0) continue;
    const move = Math.abs((bars[i].close - prev) / prev) * 100;
    if (move > 5.25) exceeded = true;
    else if (move >= 4.7) touches++;
  }
  return countCircuitHits(bars) <= MAX_CIRCUIT_HITS_252 && (exceeded || touches < 3);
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
  const residualBeta = Math.max(MIN_RESIDUAL_BETA, Math.min(MAX_RESIDUAL_BETA, beta));
  const residuals = stock.map((r, i) => r - residualBeta * market[i]);
  const windowScore = (length: number, skip = 0) => {
    const returns = residuals.filter((_, i) => offsets[i] >= skip && offsets[i] < skip + length);
    if (returns.length < 20) return -Infinity;
    return sampleStd(returns) <= 1e-12 ? 0 : sharpeRatio(returns);
  };
  const residual = [windowScore(251), windowScore(125), windowScore(62, 21)];
  return residual.every(Number.isFinite) ? { beta, residual } : null;
}

export type HybridScore = ScoreResult & { residual: number[] };

// Normalize six independent columns within `statsPool` (defaults to all `rows`).
// Held portfolio exceptions should be excluded from `statsPool` so they do not
// distort cross-sectional mean/std, while still receiving scores against it.
export function rankHybrid<T extends { symbol: string; score: HybridScore }>(
  rows: T[],
  statsPool: readonly T[] = rows,
) {
  if (!statsPool.length) throw new Error('No Hybrid scores. Check NIFTY50 history and eligible price data.');
  const toCols = ({ score: s }: T) => [s.sharpe12m, s.sharpe6m, s.sharpe3m, ...s.residual];
  const refColumns = statsPool.map(toCols);
  const stats = refColumns[0].map((_, j) => {
    const values = refColumns.map(row => row[j]);
    return { avg: mean(values), sd: sampleStd(values) };
  });
  rows.forEach((row) => {
    const cols = toCols(row);
    const z = stats.map(({ avg, sd }, j) =>
      sd <= 1e-12 ? 0 : Math.max(-3, Math.min(3, (cols[j] - avg) / sd)));
    row.score.compositeScore = 0.3 * mean(z.slice(0, 3)) + 0.7 * mean(z.slice(3));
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
