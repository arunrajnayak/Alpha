/**
 * Corporate action detection & adjustment for the full momentum screener universe.
 *
 * Combines 4 complementary signals to cover all ~3,600+ stocks within Upstox rate limits:
 *  1. Pre-discovered pending rows in ScreenerCorporateAction (from rotating Upstox shard).
 *  2. Single market-wide NSE corporate actions fetch (catches same-week splits/bonuses).
 *  3. Price-anomaly scan (<= -8% or >= +80% over last 5 trading days) gated by Upstox
 *     getCorporateActionsByISIN() verification (eliminates false-positive earnings flushes
 *     while catching bonuses down to ~1:11).
 *  4. Recent portfolio SPLIT/BONUS transactions (idempotent — never re-flushes once applied).
 *
 * On confirmation: flushes ScreenerPrice, re-fetches adjusted candles from Upstox,
 * re-seeds StockATH, and marks ScreenerCorporateAction.appliedAt for idempotency.
 */

import { prisma } from '@/lib/db';
import { flushAndRefetchStock } from './prices';
import { withConcurrency } from './utils';
import { logger } from '@/lib/logger';
import { seedATH } from './ath';
import { daysAgo, todayIST } from './dates';
import { getInstrumentData } from '@/lib/instrument-service';
import { fetchCorporateActionsByISIN } from '@/lib/upstox-client';
import { parseSplitBonusRatio, parseUpstoxCorporateAction } from '@/lib/corporate-actions';
import { fetchNSECorporateActions } from '@/lib/nse-api';
import { parseNSEDateToStr } from '@/lib/format';
import { getSymbolResolver } from '@/lib/amfi';
import { todayISTYmd } from '@/lib/tz';
import { subDays } from 'date-fns';

const caLogger = logger.scope('CorpActions');

// Thresholds for anomaly pre-filter across all 3,600+ stocks
const DROP_THRESHOLD = -0.08;         // >= 8% drop (catches down to ~1:11 bonus)
const EXTREME_DROP_THRESHOLD = -0.25; // Safety-net flush when Upstox verification fails
const JUMP_THRESHOLD = 0.80;          // >= 80% jump (reverse splits)

interface UniverseInstrument {
  symbol: string;
  instrumentKey: string;
}

interface FlushCandidate {
  symbol: string;
  instrumentKey: string;
  reason: string;
  records: Array<{ exDate: string; type: 'SPLIT' | 'BONUS'; ratio: number; isin?: string; source: string }>;
}

/**
 * Detect splits/bonuses across the entire screener universe and flush + re-fetch affected stocks.
 */
export async function detectAndFlushAnomalies(
  universeInstruments?: UniverseInstrument[],
): Promise<{ flushed: string[] }> {
  const flushed: string[] = [];
  const today = todayIST();
  const staleCutoff = daysAgo(60, today);

  const universeMap = new Map<string, string>();
  if (universeInstruments) {
    for (const inst of universeInstruments) {
      universeMap.set(inst.symbol.toUpperCase(), inst.instrumentKey);
    }
  }

  const resolveKeyAndIsin = async (
    symbol: string
  ): Promise<{ instrumentKey?: string; isin?: string }> => {
    const upper = symbol.toUpperCase();
    const mappedKey = universeMap.get(upper);
    if (mappedKey) {
      const maybeIsin = mappedKey.split('|')[1];
      return {
        instrumentKey: mappedKey,
        isin: maybeIsin && maybeIsin.startsWith('IN') ? maybeIsin : undefined,
      };
    }
    const instData = await getInstrumentData(upper, true);
    return { instrumentKey: instData?.key, isin: instData?.isin };
  };

  // Load recently applied flushes and demergers for idempotency
  const [appliedRows, demergers] = await Promise.all([
    prisma.screenerCorporateAction.findMany({
      where: {
        appliedAt: { not: null },
        exDate: { gte: daysAgo(90, today) },
      },
      select: { symbol: true, exDate: true, type: true },
    }),
    prisma.screenerDemerger.findMany({
      where: { exDate: { gte: daysAgo(14, today) } },
      select: { symbol: true, exDate: true },
    }),
  ]);

  const appliedKeySet = new Set(appliedRows.map(r => `${r.symbol}:${r.exDate}:${r.type}`));
  const appliedBySymbol = new Map<string, string[]>();
  for (const r of appliedRows) {
    const list = appliedBySymbol.get(r.symbol) ?? [];
    list.push(r.exDate);
    appliedBySymbol.set(r.symbol, list);
  }
  const demergerSet = new Set(demergers.map(d => `${d.symbol}:${d.exDate}`));

  const queueMap = new Map<string, FlushCandidate>();
  const enqueue = (
    symbol: string,
    instrumentKey: string,
    reason: string,
    record?: { exDate: string; type: 'SPLIT' | 'BONUS'; ratio: number; isin?: string; source: string }
  ) => {
    const upper = symbol.toUpperCase();
    let entry = queueMap.get(upper);
    if (!entry) {
      entry = { symbol: upper, instrumentKey, reason, records: [] };
      queueMap.set(upper, entry);
    }
    if (record) {
      entry.records.push(record);
    }
  };

  // ── 1. Pre-discovered pending ScreenerCorporateAction rows ─────────────────
  try {
    const pending = await prisma.screenerCorporateAction.findMany({
      where: {
        exDate: { lte: today, gte: staleCutoff },
        appliedAt: null,
      },
      select: { symbol: true, isin: true, exDate: true, type: true, ratio: true, source: true },
    });

    for (const row of pending) {
      const { instrumentKey } = await resolveKeyAndIsin(row.symbol);
      if (!instrumentKey) continue;
      enqueue(row.symbol, instrumentKey, `db_${row.source}_${row.type.toLowerCase()}`, {
        exDate: row.exDate,
        type: row.type as 'SPLIT' | 'BONUS',
        ratio: row.ratio,
        isin: row.isin ?? undefined,
        source: row.source,
      });
    }
  } catch (err) {
    caLogger.warn('Error loading pending ScreenerCorporateAction rows:', err);
  }

  // ── 2. Single market-wide NSE corporate actions fetch (last 7 days) ─────────
  try {
    const fromDate = new Date(daysAgo(7, today) + 'T00:00:00Z');
    const toDate = new Date(today + 'T00:00:00Z');
    const nseActions = await fetchNSECorporateActions(fromDate, toDate);

    if (nseActions && nseActions.length > 0) {
      for (const action of nseActions) {
        if (action.series !== 'EQ') continue;
        const sym = action.symbol.toUpperCase();
        const { type, ratio } = parseSplitBonusRatio(action.subject);
        if (!type || ratio <= 0 || ratio === 1) continue;

        const exDate = parseNSEDateToStr(action.exDate);
        if (!exDate || exDate > today || exDate < staleCutoff) continue;
        if (appliedKeySet.has(`${sym}:${exDate}:${type}`)) continue;

        const { instrumentKey, isin } = await resolveKeyAndIsin(sym);
        if (!instrumentKey) continue;

        await prisma.screenerCorporateAction.upsert({
          where: { symbol_exDate_type: { symbol: sym, exDate, type } },
          create: { symbol: sym, isin: isin ?? action.isin, exDate, type, ratio, source: 'nse' },
          update: { ratio, isin: isin ?? action.isin },
        });
        enqueue(sym, instrumentKey, `nse_${type.toLowerCase()}`, {
          exDate,
          type,
          ratio,
          isin: isin ?? action.isin,
          source: 'nse',
        });
      }
    }
  } catch (err) {
    caLogger.warn('NSE market-wide corporate action check skipped:', err);
  }

  // ── 3. Price-anomaly scan + Upstox verification across all universe stocks ──
  // Deduplicate in SQL so the remote adapter only returns six date rows.
  const recentDates = await prisma.$queryRaw<Array<{ date: string }>>`
    SELECT DISTINCT "date" FROM "ScreenerPrice" ORDER BY "date" DESC LIMIT 6
  `;

  if (recentDates.length >= 2) {
    const bySymbol = new Map<string, Array<{ date: string; close: number; instrumentKey: string }>>();
    // Use the date index and keep each response to one trading session.
    // Visiting dates oldest first preserves the order of each symbol's returns.
    for (const { date } of recentDates.reverse()) {
      const recentPrices = await prisma.screenerPrice.findMany({
        where: { date },
        select: { symbol: true, instrumentKey: true, date: true, close: true },
      });
      for (const price of recentPrices) {
        let prices = bySymbol.get(price.symbol);
        if (!prices) {
          prices = [];
          bySymbol.set(price.symbol, prices);
        }
        prices.push({ date: price.date, close: price.close, instrumentKey: price.instrumentKey });
      }
    }

    const anomalyCandidates: Array<{
      symbol: string;
      instrumentKey: string;
      date: string;
      dailyReturn: number;
    }> = [];

    for (const [symbol, prices] of bySymbol) {
      if (prices.length < 2 || queueMap.has(symbol.toUpperCase())) continue;

      for (let i = 1; i < prices.length; i++) {
        const prevClose = prices[i - 1].close;
        if (prevClose <= 0) continue;

        const dailyReturn = (prices[i].close - prevClose) / prevClose;
        if (dailyReturn <= DROP_THRESHOLD || dailyReturn >= JUMP_THRESHOLD) {
          const anomDate = prices[i].date;
          if (demergerSet.has(`${symbol}:${anomDate}`)) continue;

          // Skip if already flushed within +/- 2 days of this anomaly date
          const prevFlushes = appliedBySymbol.get(symbol.toUpperCase()) ?? [];
          const winStart = daysAgo(2, anomDate);
          const winEnd = daysAgo(-2, anomDate);
          if (prevFlushes.some(d => d >= winStart && d <= winEnd)) continue;

          anomalyCandidates.push({
            symbol: symbol.toUpperCase(),
            instrumentKey: prices[i].instrumentKey,
            date: anomDate,
            dailyReturn,
          });
          break;
        }
      }
    }

    if (anomalyCandidates.length > 0) {
      caLogger.info(
        `Verifying ${anomalyCandidates.length} price anomaly candidates (<= -8% or >= +80%) against Upstox...`
      );

      await withConcurrency(
        anomalyCandidates,
        async (cand) => {
          const maybeIsin = cand.instrumentKey.split('|')[1];
          const isin =
            maybeIsin && maybeIsin.startsWith('IN')
              ? maybeIsin
              : (await getInstrumentData(cand.symbol, true))?.isin;

          if (!isin) {
            if (cand.dailyReturn <= EXTREME_DROP_THRESHOLD || cand.dailyReturn >= JUMP_THRESHOLD) {
              enqueue(cand.symbol, cand.instrumentKey, 'extreme_price_no_isin');
            }
            return;
          }

          const res = await fetchCorporateActionsByISIN(isin);
          if (!res.ok) {
            if (cand.dailyReturn <= EXTREME_DROP_THRESHOLD || cand.dailyReturn >= JUMP_THRESHOLD) {
              enqueue(cand.symbol, cand.instrumentKey, 'extreme_price_upstox_unavailable');
            }
            return;
          }

          const winStart = daysAgo(7, cand.date);
          const winEnd = daysAgo(-2, cand.date);
          let matched = false;

          for (const ev of res.events) {
            const parsed = parseUpstoxCorporateAction(ev);
            if (!parsed.type || parsed.ratio <= 0 || parsed.ratio === 1 || !parsed.dateStr) continue;
            if (parsed.dateStr < winStart || parsed.dateStr > winEnd || parsed.dateStr > today) continue;
            if (appliedKeySet.has(`${cand.symbol}:${parsed.dateStr}:${parsed.type}`)) continue;

            matched = true;
            await prisma.screenerCorporateAction.upsert({
              where: {
                symbol_exDate_type: { symbol: cand.symbol, exDate: parsed.dateStr, type: parsed.type },
              },
              create: {
                symbol: cand.symbol,
                isin,
                exDate: parsed.dateStr,
                type: parsed.type,
                ratio: parsed.ratio,
                source: 'upstox',
              },
              update: { ratio: parsed.ratio, isin },
            });

            enqueue(cand.symbol, cand.instrumentKey, `upstox_${parsed.type.toLowerCase()}`, {
              exDate: parsed.dateStr,
              type: parsed.type,
              ratio: parsed.ratio,
              isin,
              source: 'upstox',
            });
          }

          if (!matched) {
            caLogger.debug(
              `Skipping anomaly ${cand.symbol} (${(cand.dailyReturn * 100).toFixed(1)}% on ${cand.date}) — no split/bonus in Upstox`
            );
          }
        },
        3,
        50,
        200
      );
    }
  }

  // ── 4. Recent portfolio SPLIT/BONUS transactions (idempotent) ──────────────
  try {
    const [recentCorpActionTxs, symbolMappings] = await Promise.all([
      prisma.transaction.findMany({
        where: {
          type: { in: ['SPLIT', 'BONUS'] },
          date: { gte: subDays(new Date(), 14) },
        },
        select: { symbol: true, type: true, splitRatio: true, date: true },
      }),
      prisma.symbolMapping.findMany(),
    ]);
    const resolveSymbol = getSymbolResolver(symbolMappings);

    for (const tx of recentCorpActionTxs) {
      const sym = resolveSymbol(tx.symbol).toUpperCase();
      const exDate = todayISTYmd(tx.date);
      if (exDate > today || queueMap.has(sym)) continue;

      const prevFlushes = appliedBySymbol.get(sym) ?? [];
      const winStart = daysAgo(2, exDate);
      const winEnd = daysAgo(-2, exDate);
      if (prevFlushes.some(d => d >= winStart && d <= winEnd)) continue;

      const { instrumentKey, isin } = await resolveKeyAndIsin(sym);
      if (!instrumentKey) continue;

      const ratio = tx.splitRatio || 1;
      if (ratio > 0 && ratio !== 1) {
        await prisma.screenerCorporateAction.upsert({
          where: {
            symbol_exDate_type: { symbol: sym, exDate, type: tx.type },
          },
          create: { symbol: sym, isin, exDate, type: tx.type, ratio, source: 'portfolio' },
          update: { ratio, isin },
        });
      }

      enqueue(sym, instrumentKey, `portfolio_${tx.type.toLowerCase()}`, {
        exDate,
        type: tx.type as 'SPLIT' | 'BONUS',
        ratio,
        isin,
        source: 'portfolio',
      });
    }
  } catch (err) {
    caLogger.warn('Error checking portfolio corporate action transactions:', err);
  }

  // ── 5. Flush & re-seed ATH serially (500ms spacing) ────────────────────────
  const toFlush = Array.from(queueMap.values());
  if (toFlush.length > 0) {
    caLogger.info(
      `Flushing ${toFlush.length} stocks for corporate actions: ${toFlush.map(t => `${t.symbol}(${t.reason})`).join(', ')}`
    );

    const result = await withConcurrency(
      toFlush,
      async (item) => {
        const refetchedRows = await flushAndRefetchStock(item.symbol, item.instrumentKey);
        if (refetchedRows <= 0) {
          caLogger.warn(`Skipped marking ${item.symbol} as applied — flushAndRefetchStock returned 0 rows`);
          return;
        }
        try {
          await seedATH([{ symbol: item.symbol, instrumentKey: item.instrumentKey }]);
          caLogger.info(`Re-seeded ATH for ${item.symbol} after corporate action (${item.reason})`);
        } catch (athErr) {
          caLogger.error(`Failed to re-seed ATH for ${item.symbol}:`, athErr);
        }

        // Mark all pending ScreenerCorporateAction rows for this symbol up to today as applied
        await prisma.screenerCorporateAction.updateMany({
          where: {
            symbol: item.symbol,
            exDate: { lte: today },
            appliedAt: null,
          },
          data: { appliedAt: new Date() },
        });

        flushed.push(item.symbol);
      },
      1,
      0,
      500
    );

    if (result.errors.length > 0) {
      caLogger.error(`${result.errors.length} flush failures:`, result.errors);
    }
    caLogger.info(`Flushed and re-fetched ${flushed.length} stocks: ${flushed.join(', ')}`);
  }

  return { flushed };
}
