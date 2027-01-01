/**
 * Momentum screener pipeline orchestrator.
 * Runs daily after market close to compute and store rankings.
 * Mirrors backtest/backend/engine.py scoring logic exactly.
 *
 * Performance budget (Vercel 300s limit):
 *   - Upstox API calls: ~4 OHLC + 0-5 holiday checks + 0-5 corp action refetches
 *   - Turso DB: larger chunks (200-500) to minimize round-trips
 *   - Single scoring pass produces filtered rankings and market breadth
 *   - Independent DB loads run in parallel via Promise.all
 */

import { rankHybrid, residualMomentum, passesHybridEntry, type HybridScore } from './hybrid';
import { loadNiftyReturns } from './benchmark';
import { prisma, chunkArray } from '@/lib/db';
import { ensureInstrumentMaster, getAllSymbols, getAllInstrumentData, getBESymbols } from '@/lib/instrument-service';
import { getFullQuotes, getHistoricalCandles } from '@/lib/upstox/client';
import type { UpstoxFullQuote } from '@/lib/upstox/types';
import { getCategoriesBatch } from '@/lib/amfi/service';
import { fetchAndStoreBhavcopy, isBhavcopyStale } from './bhavcopy';
import { fetchAndStoreCandles, patchTodayPrices, persistCircuitLimits } from './prices';
import { detectAndFlushAnomalies } from './corporate-actions';
import { updateATHFromPrices, loadATHMap } from './ath';
import { detectAndAdjustDemergers } from './demerger';
import { scoreStock, PARAMS, isETFWhitelisted } from './scoring';
import { resolveLastTradingDay, isMarketHours, daysAgo, todayIST } from './dates';
import { withConcurrency } from './utils';
import { logger } from '@/lib/logger';
import { saveMoodSnapshot } from '@/lib/live-mood-store';
import { ewmaVolatilityState, fillMoodVolatility, niftyVolatility, rollingStock, NIFTY_KEY } from '@/lib/live-mood';
import type { MarketHealthPoint } from '@/app/actions/market-breadth';
import { updateJob } from '@/lib/jobs';

const pipelineLogger = logger.scope('ScreenerPipeline');

// Turso batches via HTTP — safe to use larger chunks than SQLite's 999-var limit
const TURSO_WRITE_CHUNK = 200;

export interface PipelineResult {
  success: boolean;
  date: string;
  bhavcopyUpdated: number;
  candlesFetched: number;
  candlesInserted: number;
  athUpdated: number;
  universeSize: number;
  scored: number;
  ranked: number;
  corporateActionsFlushed: string[];
  errors: string[];
  durationMs: number;
}

interface InstrumentInfo {
  symbol: string;
  instrumentKey: string;
  name: string;
}

type ScoredStock = {
  symbol: string;
  instrumentKey: string;
  companyName: string;
  score: HybridScore;
  marketCapCr: number;
  marketCapCategory: string | null;
  circuitBandPct: number | null;
  sparklineData: number[];
  passesFilters: boolean; // true = in filtered set, false = all-universe only
  isStrictlyEligible: boolean; // true = passes all rules without inPortfolio exemption
};

async function heldSymbols(portfolioSymbols?: Set<string>) {
  // Ensure active portfolio symbols are loaded so held BE / narrow-circuit stocks are retained
  let activePortfolioSymbols = portfolioSymbols;
  if (!activePortfolioSymbols) {
    try {
      const txns = await prisma.transaction.findMany({ select: { symbol: true, type: true, quantity: true } });
      const qtyMap = new Map<string, number>();
      for (const t of txns) {
        const q = qtyMap.get(t.symbol) ?? 0;
        qtyMap.set(t.symbol, t.type === 'BUY' ? q + t.quantity : q - t.quantity);
      }
      activePortfolioSymbols = new Set([...qtyMap.entries()].filter(([, q]) => q > 0.01).map(([s]) => s));
    } catch {
      activePortfolioSymbols = new Set();
    }
  }
  return activePortfolioSymbols;
}

async function scoringUniverse(activePortfolioSymbols: Set<string>) {
  await ensureInstrumentMaster();
  const allSymbols = await getAllSymbols();
  const instrumentMap = await getAllInstrumentData(allSymbols);
  const instruments: InstrumentInfo[] = [];
  for (const [symbol, data] of instrumentMap) {
    instruments.push({ symbol, instrumentKey: data.key, name: data.name });
  }
  const tradeable = instruments.filter(i => {
    if (i.instrumentKey.startsWith('NSE_INDEX|')) return false;
    // Exclude ETFs/Mutual Funds (INF ISIN prefix) unless whitelisted (e.g. GOLDBEES, SILVERBEES)
    const isin = i.instrumentKey.split('|')[1] || '';
    if (isin.startsWith('INF') && !isETFWhitelisted(i.symbol)) return false;
    return true;
  });

  // BE (trade-to-trade) stocks are excluded from the screener universe unless held in portfolio
  const beSymbols = await getBESymbols();
  for (const [symbol, data] of instrumentMap) {
    if (data.instrumentType === 'BZ' || /-B[EZ]$/.test(symbol)) beSymbols.add(symbol);
  }
  const tradeableFiltered = tradeable.filter(i => (!beSymbols.has(i.symbol) && !i.symbol.endsWith('-BE')) || activePortfolioSymbols?.has(i.symbol));
  return { tradeable, tradeableFiltered, beSymbols };
}

async function scoringPrices(scoreableSymbols: string[], today: string) {
  const priceFromDate = daysAgo(400, today);
  type Candle = {
    date: string;
    open: number;
    low: number;
    close: number;
    high: number;
    volume: number;
    upperCircuitLimit: number | null;
    lowerCircuitLimit: number | null;
  };

  // Chunk symbol list (150 symbols per chunk) so SQLite uses the composite index
  // (symbol, date) directly, avoiding a massive 800k+ row temp B-Tree sort and connection timeouts.
  const symbolChunks = chunkArray(scoreableSymbols, 150);
  const allPrices: Array<Candle & { symbol: string }> = [];

  await withConcurrency(
    symbolChunks,
    async (chunk) => {
      const rows = await prisma.screenerPrice.findMany({
        where: {
          date: { gte: priceFromDate, lte: today },
          symbol: { in: chunk },
        },
        orderBy: [{ symbol: 'asc' }, { date: 'asc' }],
        select: {
          symbol: true,
          date: true,
          open: true,
          low: true,
          close: true,
          high: true,
          volume: true,
          upperCircuitLimit: true,
          lowerCircuitLimit: true,
        },
      });
      allPrices.push(...rows);
    },
    4,
  );
  const pricesBySymbol = new Map<string, Candle[]>();
  for (const p of allPrices) {
    let arr = pricesBySymbol.get(p.symbol);
    if (!arr) { arr = []; pricesBySymbol.set(p.symbol, arr); }
    arr.push(p);
  }
  return { pricesBySymbol, allPrices };
}

async function indexCloses(date: string) {
  const idxRows = await prisma.indexHistory.findMany({
    where: { symbol: 'NIFTY50' },
    select: { date: true, close: true },
    orderBy: { date: 'asc' },
  });
  const istFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  const index = new Map<string, number>();
  for (const row of idxRows) {
    if (row.close <= 0) continue;
    const dStr = istFmt.format(row.date);
    const dow = new Date(`${dStr}T00:00:00.000Z`).getUTCDay();
    if (dStr > date || dow === 0 || dow === 6) continue;
    index.set(dStr, row.close);
  }
  // IndexHistory sync can lag or forward-fill today with yesterday's close.
  // Refetch official Upstox candles if today is missing or looks forward-filled.
  const sortedDates = [...index.keys()].sort();
  const prevDate = sortedDates.filter(d => d < date).at(-1);
  const looksForwardFilled =
    prevDate !== undefined && index.has(date) && index.get(date) === index.get(prevDate);
  if (!index.has(date) || looksForwardFilled) {
    const { candles } = await getHistoricalCandles(NIFTY_KEY, 'day', daysAgo(45, date), date)
      .catch(() => ({ candles: [] }));
    for (const c of candles) {
      const day = c.timestamp.slice(0, 10);
      if (day <= date && c.close > 0 && (!index.has(day) || day === date || looksForwardFilled)) {
        index.set(day, c.close);
      }
    }
    if (!index.has(date) || (prevDate !== undefined && index.get(date) === index.get(prevDate))) {
      // Upstox daily candles can lag past the 16:15 IST screener run; use the live/EOD quote OHLC close.
      const quotes = await getFullQuotes([NIFTY_KEY]).catch(() => new Map());
      const q = quotes.get(NIFTY_KEY);
      if (q?.ohlc?.close && q.ohlc.close > 0 && q.ohlc.ts) {
        const quoteDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(q.ohlc.ts));
        if (quoteDay === date) index.set(date, q.ohlc.close);
      }
    }
    if (looksForwardFilled && index.get(date) === index.get(prevDate)) {
      pipelineLogger.warn(`NIFTY50 close for ${date} still matches prior session ${prevDate} (${index.get(date)})`);
    }
  }
  if (!index.has(date)) throw new Error('Missing Nifty close for ' + date);
  return new Map([...index].sort(([a], [b]) => a.localeCompare(b)));
}

async function prepareInputs(
  date: string, scored: Pick<InstrumentInfo, 'symbol' | 'instrumentKey'>[],
  prices: Awaited<ReturnType<typeof scoringPrices>>['pricesBySymbol'],
  history: MarketHealthPoint[], index: Map<string, number>,
) {
  const closes = [...index.values()].filter((v, i, a) => v !== a[i - 1]);
  const ewma = ewmaVolatilityState(closes);
  const stocks = scored.map(s => rollingStock(s.instrumentKey, prices.get(s.symbol)!));
  await saveMoodSnapshot({
    date, stocks, history: fillMoodVolatility(history, index), closes,
    ...(ewma ? { prevClose: ewma.prevClose, prevEwmaVar: ewma.variance } : {}),
  });
}

async function fetchNiftyCandlesWithQuoteFallback(
  date: string,
): Promise<{ candles: { timestamp: string; close: number }[] }> {
  const result: { candles: { timestamp: string; close: number }[] } = await getHistoricalCandles(
    NIFTY_KEY,
    'day',
    daysAgo(400, date),
    date,
  ).catch(() => ({ candles: [] }));
  const hasDate = result.candles.some(c => c.timestamp.slice(0, 10) === date && c.close > 0);
  if (!hasDate) {
    // Upstox daily candles can lag past the 16:15 IST screener run; fall back to live/EOD quote close.
    const quotes = await getFullQuotes([NIFTY_KEY]).catch(() => new Map<string, UpstoxFullQuote>());
    const q = quotes.get(NIFTY_KEY);
    const quoteClose = q?.ohlc?.close && q.ohlc.close > 0 ? q.ohlc.close : q?.last_price;
    const quoteTs =
      q?.ohlc?.ts ?? (q?.last_trade_time ? Number(q.last_trade_time) || Date.parse(q.last_trade_time) : undefined);
    if (quoteClose && quoteClose > 0 && quoteTs) {
      const quoteDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(quoteTs));
      if (quoteDay === date) {
        result.candles.push({ timestamp: `${date}T00:00:00+05:30`, close: quoteClose });
      }
    }
  }
  return result;
}

// First installation only. Read existing data without rerunning price ingestion or writing ranks.
export async function bootstrapMoodInputs(previousClose?: string) {
  const date = previousClose ?? await resolveLastTradingDay();
  const config = await prisma.appConfig.findUniqueOrThrow({ where: { key: 'market_health_history_daily' } });
  const { tradeableFiltered } = await scoringUniverse(await heldSymbols());
  const { pricesBySymbol } = await scoringPrices(tradeableFiltered.map(i => i.symbol), date);
  const nifty = await loadNiftyReturns(prisma, date, () => fetchNiftyCandlesWithQuoteFallback(date));
  const scored = tradeableFiltered.filter(({ symbol }) => {
    const candles = pricesBySymbol.get(symbol);
    if (!candles || candles.length < 248) return false;
    const momentum = residualMomentum(candles, nifty);
    return momentum && scoreStock(candles.map(c => c.close), candles.map(c => c.high),
      candles.map(c => c.volume), symbol, undefined, { skipFilters: true, beta: momentum.beta });
  });
  await prepareInputs(date, scored, pricesBySymbol, JSON.parse(config.value), await indexCloses(date));
  return { date, stocks: scored.length };
}

export async function runScreenerPipeline(jobId?: string, portfolioSymbols?: Set<string>, targetDate?: string): Promise<PipelineResult> {
  const start = Date.now();
  const TIMEOUT_MS = 270_000;
  const today = targetDate ?? (await resolveLastTradingDay());
  const duringMarket = today === todayIST() && isMarketHours();
  const errors: string[] = [];

  const activePortfolioSymbols = await heldSymbols(portfolioSymbols);

  const isTimedOut = () => Date.now() - start > TIMEOUT_MS;
  const elapsed = () => `${((Date.now() - start) / 1000).toFixed(1)}s`;

  const progress = async (pct: number, msg: string) => {
    if (jobId) await updateJob(jobId, pct, msg).catch(() => {});
  };

  pipelineLogger.info(`Pipeline start for ${today}${duringMarket ? ' (market open — T-1)' : ''}`);

  // ── Step 1: Bhavcopy (weekly refresh) ──────────────────────────────────────
  let bhavcopyUpdated = 0;
  try {
    if (await isBhavcopyStale()) {
      const bhavcopy = await fetchAndStoreBhavcopy(today);
      bhavcopyUpdated = bhavcopy.updated;
    } else {
      pipelineLogger.info('Bhavcopy fresh — skipping');
    }
  } catch (err) {
    errors.push(`Bhavcopy: ${(err as Error).message}`);
  }
  await progress(5, 'Bhavcopy done');
  pipelineLogger.info(`[${elapsed()}] Bhavcopy done`);

  // ── Step 2: Load instruments ───────────────────────────────────────────────
  const { tradeable, tradeableFiltered, beSymbols } = await scoringUniverse(activePortfolioSymbols);
  pipelineLogger.info(`[${elapsed()}] ${tradeableFiltered.length} tradeable instruments (${beSymbols.size} BE series; portfolio BE retained)`);
  await progress(10, `${tradeableFiltered.length} instruments`);

  // ── Step 3: Patch today's prices (batch OHLC) ─────────────────────────────
  let candlesFetched = 0;
  let candlesInserted = 0;
  let ohlcMissing: Array<{ symbol: string; instrumentKey: string }> = [];
  try {
    const priceResult = await patchTodayPrices(tradeable, today, duringMarket);
    candlesFetched = priceResult.patched;
    candlesInserted = priceResult.patched;
    ohlcMissing = priceResult.missing;
    if (priceResult.errors.length > 0) errors.push(...priceResult.errors.slice(0, 10));
  } catch (err) {
    errors.push(`Prices: ${(err as Error).message}`);
    pipelineLogger.error('Price patch failed:', err);
  }
  pipelineLogger.info(`[${elapsed()}] Prices patched: ${candlesFetched}; missing live_ohlc: ${ohlcMissing.length}`);

  // ── Step 3a: Historical candle fallback for stocks missing from OHLC batch ─
  // Root cause of "stocks missing from pre-filtered list after cron":
  // At exactly 4:00 PM IST (~20 min after closing auction), Upstox's live_ohlc
  // endpoint hasn't yet published the final EOD candle for some stocks. The
  // previous code fell back to prev_ohlc (T-1's close), silently storing
  // yesterday's price as today's — stocks near their 200 DMA would then
  // fail the filter. The historical candle API uses a separate settled-data
  // endpoint and is typically ready within a few minutes of market close.
  // Only run after close: during market hours today's historical candle isn't
  // available yet, so the missing-OHLC case there is expected and harmless.
  if (!duringMarket && ohlcMissing.length > 0) {
    // Scope to scoreableInsts subset — no point fetching for stocks we won't score.
    // We haven't computed scoreableInsts yet, so filter by instrument type as a proxy:
    // exclude INDEX instruments (they're already filtered in tradeable).
    pipelineLogger.info(
      `[${elapsed()}] ${ohlcMissing.length} stocks had no live_ohlc — retrying via historical candle API (settled EOD data)`,
    );
    if (ohlcMissing.length <= 200) {
      // Only log names for a manageable count to keep logs readable
      pipelineLogger.info(`Missing symbols: ${ohlcMissing.map(i => i.symbol).join(', ')}`);
    }
    try {
      const fallbackResult = await fetchAndStoreCandles(ohlcMissing, today);
      pipelineLogger.info(
        `[${elapsed()}] Historical fallback: inserted ${fallbackResult.inserted} candles for ${fallbackResult.fetched} stocks`,
      );
      candlesInserted += fallbackResult.inserted;
      if (fallbackResult.errors.length > 0) errors.push(...fallbackResult.errors.slice(0, 5));
    } catch (err) {
      errors.push(`Historical fallback: ${(err as Error).message}`);
      pipelineLogger.error('Historical candle fallback failed:', err);
    }
  }
  pipelineLogger.info(`[${elapsed()}] Price step done`);

  // Freshness guard: verify prices were actually stored for today.
  // If patchTodayPrices silently failed (key mismatch, market closed, API error),
  // abort early rather than scoring on stale data.
  const todayPriceCount = await prisma.screenerPrice.count({ where: { date: today } });
  const minExpectedPrices = Math.max(100, Math.floor(tradeable.length * 0.7));
  pipelineLogger.info(`[${elapsed()}] Price freshness check: ${todayPriceCount} rows for ${today} (min ${minExpectedPrices})`);
  if (todayPriceCount < minExpectedPrices) {
    const msg = `Price freshness check failed: only ${todayPriceCount} prices for ${today} (expected >= ${minExpectedPrices}, 70% of ${tradeable.length} tradeable). ` +
      `OHLC batch may have failed or market may be closed. Aborting to prevent stale rankings.`;
    pipelineLogger.error(msg);
    errors.push(msg);
    return {
      success: false, date: today, bhavcopyUpdated, candlesFetched, candlesInserted,
      athUpdated: 0, universeSize: tradeable.length, scored: 0, ranked: 0,
      corporateActionsFlushed: [], errors, durationMs: Date.now() - start,
    };
  }
  await progress(25, 'Prices patched');

  // ── Step 3b: Corporate action detection ────────────────────────────────────
  let corporateActionsFlushed: string[] = [];
  try {
    const caResult = await detectAndFlushAnomalies(tradeable);
    corporateActionsFlushed = caResult.flushed;
    if (caResult.flushed.length > 0) {
      pipelineLogger.info(`Corp actions flushed: ${caResult.flushed.join(', ')}`);
    }
  } catch (err) {
    errors.push(`Corp action: ${(err as Error).message}`);
  }
  pipelineLogger.info(`[${elapsed()}] Corp actions done`);
  await progress(28, 'Corp actions done');

  // ── Step 3c: Demerger price adjustment ─────────────────────────────────────
  // Runs after flush (3b) so refetched data gets adjusted,
  // and before ATH update (5) so ATH sees correct prices.
  // Uses NSE API to identify demergers specifically (not splits/bonuses).
  try {
    const universeSymbols = new Set(tradeable.map(i => i.symbol));
    const demergerResult = await detectAndAdjustDemergers(universeSymbols);
    if (demergerResult.adjusted.length > 0) {
      pipelineLogger.info(`Demerger adjusted: ${demergerResult.adjusted.join(', ')}`);
    }
    if (demergerResult.errors.length > 0) {
      errors.push(...demergerResult.errors);
    }
  } catch (err) {
    errors.push(`Demerger: ${(err as Error).message}`);
  }
  pipelineLogger.info(`[${elapsed()}] Demerger check done`);
  await progress(30, 'Demerger check done');

  // ── Step 4: Load mcap EARLY for filtering ──────────────────────────────────
  // Load mcap before the big price query so we can filter to scoreable stocks only
  const mcapMap = new Map<string, number>();
  const allMcap = await prisma.stockMarketCap.findMany({ select: { symbol: true, marketCap: true } });
  for (const row of allMcap) mcapMap.set(row.symbol, row.marketCap);

  // Fallback: if a stock is missing from StockMarketCap (e.g. bhavcopy had a gap or
  // the weekly refresh hasn't run yet), use the last known marketCapCr from MomentumScore.
  // This prevents previously-ranked stocks from being silently dropped just because
  // their bhavcopy row is temporarily absent.
  const lastKnownMcap = await prisma.momentumScore.findMany({
    where: { marketCapCr: { gt: 0 } },
    select: { symbol: true, marketCapCr: true },
    orderBy: { computedDate: 'desc' },
    distinct: ['symbol'],
  });
  let mcapFallbackCount = 0;
  for (const row of lastKnownMcap) {
    if (!mcapMap.has(row.symbol)) {
      mcapMap.set(row.symbol, row.marketCapCr);
      mcapFallbackCount++;
    }
  }
  if (mcapFallbackCount > 0) {
    pipelineLogger.info(`[${elapsed()}] mcap fallback: ${mcapFallbackCount} symbols rescued from last known MomentumScore`);
  }

  // All tab: score all tradeable instruments without market cap filter.
  // Market cap filter (>= 1,000 Cr) is applied selectively to the Pre-filtered set during scoring.
  const scoreableInsts = tradeableFiltered;
  pipelineLogger.info(`[${elapsed()}] ${scoreableInsts.length} scoreable instruments for all-universe scoring`);

  // ── Step 4b: Circuit check (skip if already >90s to save time) ─────────────
  const keyToSymbol = new Map<string, string>();
  for (const inst of scoreableInsts) keyToSymbol.set(inst.instrumentKey, inst.symbol);

  const circuitMap = new Map<string, number>();
  const circuitLimitUpdates: Array<{ symbol: string; upperCircuitLimit: number; lowerCircuitLimit: number }> = [];
  if (Date.now() - start < 90_000) {
    try {
      const allKeys = scoreableInsts.map(i => i.instrumentKey);
      const quotes = await getFullQuotes(allKeys);
      for (const [, quote] of quotes) {
        if (quote.lower_circuit_limit > 0) {
          const bandWidth = (quote.upper_circuit_limit - quote.lower_circuit_limit) / quote.lower_circuit_limit;
          const symbol = keyToSymbol.get(quote.instrument_token);
          // Post-market Upstox API returns ~6.2% (±3%) bounds for normal liquid stocks.
          // Real 2% circuit = ~4.1%, Real 5% circuit = ~10.5%, 10% circuit = ~22.2%, 20% = ~50%.
          // Filter out post-market artifacts (5.5% - 7.5% when !duringMarket) so post-market API bounds
          // do not misclassify liquid stocks as narrow circuit band.
          const isPostMarketArtifact = !duringMarket && bandWidth >= 0.055 && bandWidth <= 0.075;
          if (symbol && !isPostMarketArtifact) {
            circuitMap.set(symbol, bandWidth);
            // Only persist post-close limits (published on `today`, effective next trading session).
            if (!duringMarket && quote.upper_circuit_limit >= quote.lower_circuit_limit) {
              circuitLimitUpdates.push({
                symbol,
                upperCircuitLimit: quote.upper_circuit_limit,
                lowerCircuitLimit: quote.lower_circuit_limit,
              });
            }
          }
        }
      }
      pipelineLogger.info(`[${elapsed()}] Circuit check: ${circuitMap.size} stocks`);
      if (circuitLimitUpdates.length > 0) {
        await persistCircuitLimits(today, circuitLimitUpdates);
      }
    } catch (err) {
      errors.push(`Circuit check: ${(err as Error).message}`);
      pipelineLogger.warn('Circuit check failed, continuing without:', err);
    }
  } else {
    pipelineLogger.warn(`[${elapsed()}] Skipping circuit check (>90s elapsed) — using last known circuit bands`);
    errors.push('Circuit check skipped (time pressure) — fell back to last known circuit bands');
  }
  // Fallback: if a symbol is missing from fresh quotes (e.g., >90s timeout, API error,
  // or post-market artifact), reuse its last known circuitBandPct from MomentumScore
  // so narrow-circuit stocks cannot silently bypass the filter.
  try {
    const lastKnownCircuit = await prisma.momentumScore.findMany({
      where: { circuitBandPct: { not: null } },
      select: { symbol: true, circuitBandPct: true },
      orderBy: { computedDate: 'desc' },
      distinct: ['symbol'],
    });
    let circuitFallbackCount = 0;
    for (const row of lastKnownCircuit) {
      if (!circuitMap.has(row.symbol) && row.circuitBandPct !== null) {
        circuitMap.set(row.symbol, row.circuitBandPct / 100);
        circuitFallbackCount++;
      }
    }
    if (circuitFallbackCount > 0) {
      pipelineLogger.info(`[${elapsed()}] circuit fallback: ${circuitFallbackCount} symbols rescued from last known MomentumScore`);
    }
  } catch (err) {
    errors.push(`Circuit fallback: ${(err as Error).message}`);
    pipelineLogger.warn('Failed to load last known circuit bands:', err);
  }
  await progress(40, 'Circuit check done');

  // ── Step 5: ATH update ─────────────────────────────────────────────────────
  let athUpdated = 0;
  try {
    const athResult = await updateATHFromPrices(today);
    athUpdated = athResult.updated;
  } catch (err) {
    errors.push(`ATH: ${(err as Error).message}`);
  }
  pipelineLogger.info(`[${elapsed()}] ATH updated: ${athUpdated}`);

  // ── Timeout check ──────────────────────────────────────────────────────────
  if (isTimedOut()) {
    pipelineLogger.warn('Timeout after data-fetch — returning partial');
    errors.push('Pipeline timed out before scoring');
    return {
      success: false, date: today, bhavcopyUpdated, candlesFetched, candlesInserted,
      athUpdated, universeSize: tradeable.length, scored: 0, ranked: 0,
      corporateActionsFlushed, errors, durationMs: Date.now() - start,
    };
  }

  // ── Step 6: Parallel DB loads ──────────────────────────────────────────────
  const scoreableSymbols = scoreableInsts.map(i => i.symbol);
  const [amfiCategories, athMap, niftyMap] = await Promise.all([
    getCategoriesBatch(scoreableSymbols),
    loadATHMap(),
    loadNiftyReturns(prisma, today, () => fetchNiftyCandlesWithQuoteFallback(today)),
  ]);

  const [prevRanks, rankingHistory] = await Promise.all([
    loadPreviousDayRanks(today, 'filtered'),
    loadRankingHistoryForStats('filtered', today),
  ]);

  pipelineLogger.info(`[${elapsed()}] DB loads complete (including ${niftyMap.size} NIFTY benchmark dates)`);
  await progress(50, 'Loading prices...');

  // ── Step 7: Load prices (only for scoreable stocks) ────────────────────────
  const { pricesBySymbol, allPrices } = await scoringPrices(scoreableSymbols, today);
  pipelineLogger.info(`[${elapsed()}] Loaded ${allPrices.length} price rows for ${pricesBySymbol.size} symbols`);
  await progress(60, 'Scoring...');

  // ── Step 8: SINGLE scoring pass (both filtered + all-universe) ─────────────
  const allScored: ScoredStock[] = [];
  let scoringFailures = 0;
  let tracked52w = 0;
  let near52wHighCount = 0;
  let near52wLowCount = 0;

  for (const inst of scoreableInsts) {
    try {
      const bandWidth = circuitMap.get(inst.symbol);
      // Circuit filter only applies to pre-filtered list (not all-universe)

      const candles = pricesBySymbol.get(inst.symbol);
      if (!candles || candles.length < 248) continue;

      const closes = candles.map(c => c.close);
      const highs = candles.map(c => c.high);
      const volumes = candles.map(c => c.volume);

      const storedATH = athMap.get(inst.symbol);
      const mcap = mcapMap.get(inst.symbol) ?? 0;

      const momentum = residualMomentum(candles, niftyMap);
      if (!momentum) continue;
      const { beta } = momentum;

      // Score with skipFilters to get all-universe result
      const allResult = scoreStock(closes, highs, volumes, inst.symbol, storedATH, { skipFilters: true, beta });
      if (!allResult) continue;

      // Circuit band < 15% (2% and 5% circuit stocks) excluded unless part of portfolio; 10% and 20% circuits are allowed
      // Market cap must be >= 1,500 Cr (or whitelisted ETF / portfolio holding)
      // BE series and 5% circuit limit stocks are ranked ONLY if they are part of portfolio
      const filteredResult = scoreStock(closes, highs, volumes, inst.symbol, storedATH, { beta });
      const isBE = beSymbols.has(inst.symbol) || inst.symbol.endsWith('-BE');
      const inPortfolio = !!activePortfolioSymbols?.has(inst.symbol);
      const passesBaseMcap = (mcap >= PARAMS.mcapMinCr) || isETFWhitelisted(inst.symbol);
      const passesBaseCircuit = bandWidth === undefined || bandWidth >= 0.15;
      const passesEntry = isETFWhitelisted(inst.symbol) || passesHybridEntry(candles);
      const isStrictlyEligible =
        filteredResult !== null && passesBaseCircuit && passesBaseMcap && !isBE && passesEntry;
      const passesFilters =
        filteredResult !== null &&
        (passesBaseCircuit || inPortfolio) &&
        (passesBaseMcap || inPortfolio) &&
        (!isBE || inPortfolio) &&
        (passesEntry || inPortfolio);

      const sparkline = closes.slice(-50);

      if (candles.length >= 252) {
        const w52 = candles.slice(-252);
        let h52 = 0;
        let l52 = Infinity;
        for (const c of w52) {
          if (c.high > h52) h52 = c.high;
          if (c.low > 0 && c.low < l52) l52 = c.low;
        }
        const lastClose = w52[w52.length - 1].close;
        if (lastClose > 0 && h52 > 0 && l52 < Infinity) {
          tracked52w++;
          if (lastClose >= 0.90 * h52) near52wHighCount++;
          if (lastClose <= 1.10 * l52) near52wLowCount++;
        }
      }

      allScored.push({
        symbol: inst.symbol,
        instrumentKey: inst.instrumentKey,
        companyName: inst.name,
        score: { ...allResult, ...momentum },
        marketCapCr: mcap,
        marketCapCategory: amfiCategories.get(inst.symbol) || null,
        circuitBandPct: bandWidth !== undefined ? Math.round(bandWidth * 100 * 10) / 10 : null,
        sparklineData: sparkline,
        passesFilters,
        isStrictlyEligible,
      });
    } catch {
      scoringFailures++;
    }
  }

  // Normalize strictly eligible stocks only so held exemptions do not distort mean/std.
  // `allScored` keeps compositeScore: 0 and is used strictly for market breadth counts (do not sort by compositeScore).
  const filteredScored = allScored.filter(s => s.passesFilters);
  const eligibleStatsPool = filteredScored.filter(s => s.isStrictlyEligible);
  rankHybrid(filteredScored, eligibleStatsPool);

  if (scoringFailures > 0) {
    errors.push(`${scoringFailures} stocks failed scoring`);
  }
  pipelineLogger.info(`[${elapsed()}] Scored: ${filteredScored.length} filtered, ${allScored.length} all`);
  await progress(70, `Scored ${filteredScored.length} filtered`);

  // ── Step 9: Store filtered rankings ────────────────────────────────────────
  await prisma.momentumScore.updateMany({
    where: { isActive: true, rankType: 'filtered' },
    data: { isActive: false },
  });
  await prisma.momentumScore.deleteMany({ where: { computedDate: today, rankType: 'filtered' } });

  const filteredRows = buildScoreRows(filteredScored, today, 'filtered', prevRanks, rankingHistory);
  for (const chunk of chunkArray(filteredRows, TURSO_WRITE_CHUNK)) {
    await prisma.momentumScore.createMany({ data: chunk });
  }

  await prisma.rankingHistory.deleteMany({ where: { date: today, rankType: 'filtered' } });
  const filteredHistoryRows = filteredScored.map((s, idx) => ({
    symbol: s.symbol, date: today, rank: idx + 1,
    compositeScore: s.score.compositeScore, rankType: 'filtered',
  }));
  for (const chunk of chunkArray(filteredHistoryRows, TURSO_WRITE_CHUNK)) {
    await prisma.rankingHistory.createMany({ data: chunk });
  }

  pipelineLogger.info(`[${elapsed()}] Ranked scores stored`);
  await progress(85, 'Rankings stored');

  // ── Step 10: Update daily market health history in AppConfig ───────────────
  try {
    const total = allScored.length;
    if (total > 0) {
      const above200 = allScored.filter(s => s.score.aboveDma200Pct >= 0).length;
      const above100 = allScored.filter(s => s.score.aboveDma100).length;
      const above50 = allScored.filter(s => s.score.aboveDma50).length;
      const above20 = allScored.filter(s => s.score.aboveDma20).length;
      const near10 = allScored.filter(s => s.score.athProximity >= 0.90).length;
      const near20 = allScored.filter(s => s.score.athProximity >= 0.80).length;
      const near30 = allScored.filter(s => s.score.athProximity >= 0.70).length;

      const pctNear52wHigh = tracked52w > 0 ? Number(((near52wHighCount / tracked52w) * 100).toFixed(1)) : undefined;
      const pctNear52wLow = tracked52w > 0 ? Number(((near52wLowCount / tracked52w) * 100).toFixed(1)) : undefined;
      const netNhNl52w =
        pctNear52wHigh !== undefined && pctNear52wLow !== undefined
          ? Number((pctNear52wHigh - pctNear52wLow).toFixed(2))
          : undefined;

      // Compute 20d realized vol + RiskMetrics EWMA-94 vol using IST weekday dates
      const niftyByDate = await indexCloses(today);
      const closes = [...niftyByDate.values()];
      const niftyVol20d = niftyVolatility(closes);
      const niftyVolEwma94 = ewmaVolatilityState(closes)?.vol;

      const todayStats = {
        date: today,
        totalStocks: total,
        pctAbove200Dma: Number(((above200 / total) * 100).toFixed(1)),
        pctAbove100Dma: Number(((above100 / total) * 100).toFixed(1)),
        pctAbove50Dma: Number(((above50 / total) * 100).toFixed(1)),
        pctAbove20Dma: Number(((above20 / total) * 100).toFixed(1)),
        pctNearAth10: Number(((near10 / total) * 100).toFixed(1)),
        pctNearAth20: Number(((near20 / total) * 100).toFixed(1)),
        pctNearAth30: Number(((near30 / total) * 100).toFixed(1)),
        ...(pctNear52wHigh !== undefined ? { pctNear52wHigh } : {}),
        ...(pctNear52wLow !== undefined ? { pctNear52wLow } : {}),
        ...(netNhNl52w !== undefined ? { netNhNl52w } : {}),
        ...(niftyVol20d !== undefined ? { niftyVol20d } : {}),
        ...(niftyVolEwma94 !== undefined ? { niftyVolEwma94 } : {}),
      };

      const existingConfig = await prisma.appConfig.findUnique({
        where: { key: 'market_health_history_daily' },
      });
      let historyList: MarketHealthPoint[] = [];
      if (existingConfig?.value) {
        try {
          historyList = JSON.parse(existingConfig.value);
        } catch {}
      }
      historyList = historyList.filter(h => h.date !== today);
      historyList.push(todayStats);

      await prisma.appConfig.upsert({
        where: { key: 'market_health_history_daily' },
        create: { key: 'market_health_history_daily', value: JSON.stringify(historyList) },
        update: { value: JSON.stringify(historyList) },
      });
      pipelineLogger.info(`[${elapsed()}] Market health history synced for ${today}`);
      if (!targetDate || today === await resolveLastTradingDay()) {
        await prepareInputs(today, allScored, pricesBySymbol, historyList, niftyByDate)
          .catch(error => pipelineLogger.warn('Unable to prepare live MMI', error));
      }
    }
  } catch (err) {
    pipelineLogger.warn('Failed to update market_health_history_daily in AppConfig:', err);
  }

  // ── Step 11: Prune old RankingHistory ──────────────────────────────────────
  try {
    for (const rt of ['filtered', 'all'] as const) {
      const distinctDates = await prisma.rankingHistory.findMany({
        where: { rankType: rt },
        select: { date: true },
        distinct: ['date'],
        orderBy: { date: 'desc' },
      });
      if (distinctDates.length > 50) {
        const cutoffDate = distinctDates[49].date;
        await prisma.rankingHistory.deleteMany({
          where: { date: { lt: cutoffDate }, rankType: rt },
        });
      }
    }
  } catch (err) {
    errors.push(`Pruning: ${(err as Error).message}`);
  }

  const duration = Date.now() - start;
  pipelineLogger.info(`[${elapsed()}] Pipeline complete: ${filteredScored.length} filtered, ${allScored.length} all`);
  await progress(100, `Done: ${filteredScored.length} filtered, ${allScored.length} all`);

  return {
    success: true, date: today, bhavcopyUpdated, candlesFetched, candlesInserted,
    athUpdated, universeSize: tradeable.length, scored: filteredScored.length,
    ranked: filteredScored.length, corporateActionsFlushed, errors,
    durationMs: duration,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildScoreRows(
  scored: ScoredStock[],
  today: string,
  rankType: string,
  prevRanks: Map<string, number>,
  history: Map<string, Array<{ date: string; rank: number }>>,
) {
  return scored.map((s, idx) => {
    const rank = idx + 1;
    const hist = history.get(s.symbol) || [];
    const allRanks = [...hist.map(h => h.rank), rank];

    return {
      computedDate: today,
      symbol: s.symbol,
      instrumentKey: s.instrumentKey,
      companyName: s.companyName,
      rank,
      compositeScore: s.score.compositeScore,
      avgSharpe: s.score.avgSharpe,
      sharpe12m: s.score.sharpe12m,
      sharpe6m: s.score.sharpe6m,
      sharpe3m: s.score.sharpe3m,
      beta: s.score.beta ?? null,
      athProximity: s.score.athProximity,
      ath: s.score.ath,
      currentPrice: s.score.currentPrice,
      dma200: s.score.dma200,
      aboveDma200Pct: s.score.aboveDma200Pct,
      aboveDma10: s.score.aboveDma10,
      aboveDma20: s.score.aboveDma20,
      aboveDma50: s.score.aboveDma50,
      aboveDma100: s.score.aboveDma100,
      medianTurnoverCr: s.score.medianTurnoverCr,
      marketCapCr: s.marketCapCr,
      marketCapCategory: s.marketCapCategory,
      sparklineData: JSON.stringify(s.sparklineData),
      circuitBandPct: s.circuitBandPct,
      prevRank: prevRanks.get(s.symbol) ?? null,
      avgRank50d: allRanks.length > 0
        ? allRanks.reduce((a, b) => a + b, 0) / allRanks.length : null,
      bestRank: allRanks.length > 0 ? Math.min(...allRanks) : null,
      appearances: allRanks.length,
      t50Pct: allRanks.length > 0
        ? (allRanks.filter(r => r <= 50).length / allRanks.length) * 100 : 0,
      t100Pct: allRanks.length > 0
        ? (allRanks.filter(r => r <= 100).length / allRanks.length) * 100 : 0,
      isActive: true,
      rankType,
    };
  });
}

async function loadPreviousDayRanks(today: string, rankType: string): Promise<Map<string, number>> {
  const prevDate = await prisma.rankingHistory.findFirst({
    where: { rankType, date: { lt: today } },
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

async function loadRankingHistoryForStats(rankType?: string, beforeDate?: string): Promise<Map<string, Array<{ date: string; rank: number }>>> {
  const where: Record<string, unknown> = {};
  if (rankType) where.rankType = rankType;
  if (beforeDate) where.date = { lt: beforeDate };
  const allHistory = await prisma.rankingHistory.findMany({
    where,
    orderBy: { date: 'asc' },
    select: { symbol: true, date: true, rank: true },
  });
  const map = new Map<string, Array<{ date: string; rank: number }>>();
  for (const row of allHistory) {
    let arr = map.get(row.symbol);
    if (!arr) { arr = []; map.set(row.symbol, arr); }
    arr.push({ date: row.date, rank: row.rank });
  }
  return map;
}
