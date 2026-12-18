import 'server-only';

import { prisma } from '@/lib/db';
import { fetchNSECorporateActions } from '@/lib/nse-api';
import {
  fetchCorporateActionsByISIN,
  UpstoxCorporateActionEvent,
} from '@/lib/upstox-client';
import {
  ensureInstrumentMaster,
  getAllInstrumentData,
  getAllSymbols,
  getInstrumentData,
} from '@/lib/instrument-service';
import { getSymbolResolver } from '@/lib/amfi';
import { subDays, addDays, format } from 'date-fns';
import { triggerRecalculatePortfolio } from '@/app/actions';
import { parseNSEDateToStr } from '@/lib/format';
import { todayISTYmd } from '@/lib/tz';
import { todayIST, daysAgo } from '@/lib/screener/dates';
import { isETFWhitelisted } from '@/lib/screener/scoring';
import { withConcurrency } from '@/lib/screener/utils';
import { logger } from '@/lib/logger';

const corpActionsLogger = logger.scope('CorpActions');

// ============================================================================
// Types
// ============================================================================

export interface CorporateActionResult {
  success: boolean;
  message: string;
  actionsAdded: number;
  details?: string[];
}

export interface UniverseShardSyncResult {
  success: boolean;
  shardIndex: number;
  totalShards: number;
  checked: number;
  discovered: number;
  rateLimited: number;
  errors: string[];
}

// ============================================================================
// Parsing Logic
// ============================================================================

function parseCleanFloat(val: string | undefined): number {
  if (!val) return NaN;
  const match = val.match(/\d+(?:\.\d+)?/);
  return match ? parseFloat(match[0]) : NaN;
}

/**
 * Converts "DD MMM YYYY", "DD Month YYYY", or "YYYY-MM-DD" to standard ISO "YYYY-MM-DD"
 */
export function parseDateStrToISO(dateStr: string): string | null {
  if (!dateStr || dateStr === '-') return null;
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);

  const match = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (!match) return null;

  const day = match[1].padStart(2, '0');
  const monthKey = match[2].toLowerCase().slice(0, 3);
  const monthMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const month = monthMap[monthKey];
  if (!month) return null;

  return `${match[3]}-${month}-${day}`;
}

/**
 * Parse an Upstox Corporate Action event to extract action type, ratio multiplier, and ex-date.
 * Supports forward splits, reverse splits (when Old/New face values are provided), and bonuses.
 */
export function parseUpstoxCorporateAction(event: UpstoxCorporateActionEvent): {
  type: 'SPLIT' | 'BONUS' | null;
  ratio: number;
  dateStr: string | null;
} {
  const eventName = (event.name || '').toLowerCase();

  // Find ex-date from event_details or fallback to expiry_date
  let rawDate = event.expiry_date;
  if (event.event_details) {
    const exDateDetail = event.event_details.find(d =>
      /ex\s+(split|bonus|dividend)\s+date/i.test(d.name)
    );
    if (exDateDetail?.value) rawDate = exDateDetail.value;
  }
  const dateStr = parseDateStrToISO(rawDate);

  if (eventName === 'split') {
    // 1. Prefer Old face value & New face value (unambiguous for both forward and reverse splits)
    if (event.event_details) {
      const oldFvDetail = event.event_details.find(d => /old\s+face\s+value/i.test(d.name));
      const newFvDetail = event.event_details.find(d => /new\s+face\s+value/i.test(d.name));
      if (oldFvDetail && newFvDetail) {
        const oldVal = parseCleanFloat(oldFvDetail.value);
        const newVal = parseCleanFloat(newFvDetail.value);
        if (oldVal > 0 && newVal > 0 && oldVal !== newVal) {
          return { type: 'SPLIT', ratio: oldVal / newVal, dateStr };
        }
      }
    }

    // 2. Fallback to event.ratio (e.g. '5:10' or '1:2')
    if (event.ratio) {
      const ratioMatch = event.ratio.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
      if (ratioMatch) {
        const num1 = parseFloat(ratioMatch[1]);
        const num2 = parseFloat(ratioMatch[2]);
        if (num1 > 0 && num2 > 0 && num1 !== num2) {
          const max = Math.max(num1, num2);
          const min = Math.min(num1, num2);
          return { type: 'SPLIT', ratio: max / min, dateStr };
        }
      }
    }
    return { type: null, ratio: 1, dateStr };
  }

  if (eventName === 'bonus') {
    if (event.ratio) {
      // Bonus X:Y means X additional shares for every Y held -> multiplier = (X / Y) + 1
      const ratioMatch = event.ratio.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
      if (ratioMatch) {
        const newShares = parseFloat(ratioMatch[1]);
        const existingShares = parseFloat(ratioMatch[2]);
        if (newShares > 0 && existingShares > 0) {
          const ratio = (newShares / existingShares) + 1;
          if (ratio > 1) {
            return { type: 'BONUS', ratio, dateStr };
          }
        }
      }
    }
    return { type: null, ratio: 1, dateStr };
  }

  return { type: null, ratio: 1, dateStr };
}

/**
 * Parse NSE corporate action subject to extract type and ratio.
 *
 * Examples:
 * - "Face Value Split (Sub-Division) - From Rs 10/- Per Share To Rs 2/- Per Share" → SPLIT, ratio 5
 * - "Stock Split From Rs.10/- to Rs.2/-" → SPLIT, ratio 5
 * - "Bonus issue 1:1" → BONUS, ratio 2
 * - "Dividend - Rs 5 Per Share" → null
 */
export function parseSplitBonusRatio(subject: string): { type: 'SPLIT' | 'BONUS' | null; ratio: number } {
  const subjectLower = subject.toLowerCase();

  // Ignore non-equity bonus issues like NCRPS, debentures, warrants, etc.
  if (
    subjectLower.includes('ncrps') ||
    subjectLower.includes('preference') ||
    subjectLower.includes('debenture') ||
    subjectLower.includes('warrant')
  ) {
    return { type: null, ratio: 1 };
  }

  // Pattern for Face Value Split: "From Rs X/- ... To Rs Y/-" or "From Rs. X to Re. Y"
  const splitMatch = subjectLower.match(
    /(?:face value split|stock\s*split).*?(?:from\s*)?(?:rs\.?|re\.?)\s*(\d+(?:\.\d+)?)\s*\/?-?\s*(?:per share)?\s*to\s*(?:rs\.?|re\.?)\s*(\d+(?:\.\d+)?)/i
  );
  if (splitMatch) {
    const oldFaceValue = parseFloat(splitMatch[1]);
    const newFaceValue = parseFloat(splitMatch[2]);
    if (newFaceValue > 0 && oldFaceValue > 0 && oldFaceValue !== newFaceValue) {
      return { type: 'SPLIT', ratio: oldFaceValue / newFaceValue };
    }
  }

  // Alternative split pattern: "Stock Split X:Y" or "Split X:Y"
  const splitRatioMatch = subjectLower.match(/(?:stock\s+)?split.*?(\d+)\s*:\s*(\d+)/i);
  if (splitRatioMatch) {
    const num1 = parseInt(splitRatioMatch[1], 10);
    const num2 = parseInt(splitRatioMatch[2], 10);
    if (num1 > 0 && num2 > 0 && num1 !== num2) {
      return { type: 'SPLIT', ratio: Math.max(num1, num2) / Math.min(num1, num2) };
    }
  }

  // Pattern for Bonus: "Bonus X:Y" or "Bonus issue X:Y"
  const bonusMatch = subjectLower.match(/bonus.*?(\d+)\s*:\s*(\d+)/i);
  if (bonusMatch) {
    const newShares = parseInt(bonusMatch[1], 10);
    const existingShares = parseInt(bonusMatch[2], 10);
    if (newShares > 0 && existingShares > 0) {
      const ratio = (newShares / existingShares) + 1;
      return { type: 'BONUS', ratio };
    }
  }

  return { type: null, ratio: 1 };
}

// ============================================================================
// Portfolio Eligibility Helper
// ============================================================================

/**
 * Build a fast point-in-time holding checker by replaying all transactions chronologically.
 * Returns true if the portfolio held > 0.001 shares of `symbol` strictly before `exDateStr` (cum-date).
 */
async function buildHeldBeforeChecker(): Promise<{
  symbols: string[];
  wasHeldBefore: (symbol: string, exDateStr: string) => boolean;
}> {
  const [transactions, symbolMappings] = await Promise.all([
    prisma.transaction.findMany({
      orderBy: { date: 'asc' },
      select: { date: true, symbol: true, type: true, quantity: true, splitRatio: true, newSymbol: true },
    }),
    prisma.symbolMapping.findMany(),
  ]);

  const resolveSymbol = getSymbolResolver(symbolMappings);
  const holdings = new Map<string, number>();
  const timeline = new Map<string, Array<{ dateStr: string; qtyAfter: number }>>();
  const activeSymbols = new Set<string>();

  for (const tx of transactions) {
    const sym = resolveSymbol(tx.symbol).toUpperCase();
    const dateStr = todayISTYmd(tx.date);
    const current = holdings.get(sym) ?? 0;

    if (tx.type === 'SYMBOL_CHANGE' && tx.newSymbol) {
      const newSym = resolveSymbol(tx.newSymbol).toUpperCase();
      if (newSym !== sym && current > 0) {
        holdings.set(sym, 0);
        holdings.set(newSym, (holdings.get(newSym) ?? 0) + current);
        const oldList = timeline.get(sym) ?? [];
        oldList.push({ dateStr, qtyAfter: 0 });
        timeline.set(sym, oldList);
        const newList = timeline.get(newSym) ?? [];
        newList.push({ dateStr, qtyAfter: holdings.get(newSym)! });
        timeline.set(newSym, newList);
      }
      continue;
    }

    let next = current;

    if (tx.type === 'BUY') {
      activeSymbols.add(sym);
      next = current + tx.quantity;
    } else if (tx.type === 'SELL') {
      activeSymbols.add(sym);
      next = Math.max(0, current - tx.quantity);
    } else if (tx.type === 'SPLIT' || tx.type === 'BONUS') {
      const ratio = tx.splitRatio || 1;
      if (current > 0) next = current * ratio;
    }

    holdings.set(sym, next);
    let list = timeline.get(sym);
    if (!list) {
      list = [];
      timeline.set(sym, list);
    }
    list.push({ dateStr, qtyAfter: next });
  }

  const wasHeldBefore = (symbol: string, exDateStr: string): boolean => {
    const list = timeline.get(symbol.toUpperCase());
    if (!list || list.length === 0) return false;

    let lastQty = 0;
    for (const entry of list) {
      if (entry.dateStr < exDateStr) {
        lastQty = entry.qtyAfter;
      } else {
        break;
      }
    }
    return lastQty > 0.001;
  };

  return {
    symbols: Array.from(activeSymbols).sort(),
    wasHeldBefore,
  };
}

// ============================================================================
// Corporate Action Management
// ============================================================================

/**
 * Add a corporate action to the database (idempotent within +/- 12 hours of UTC midnight).
 */
export async function addCorporateAction(
  symbol: string,
  date: string,
  type: 'SPLIT' | 'BONUS',
  ratio: number,
  description: string = 'Auto-synced from Upstox'
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanDateStr = date.slice(0, 10);
    const actionDate = new Date(cleanDateStr + 'T00:00:00.000Z');
    const normalizedSymbol = symbol.toUpperCase();

    // Check for existing action within +/- 12 hours (handles UTC vs IST midnight)
    const existing = await prisma.transaction.findFirst({
      where: {
        symbol: normalizedSymbol,
        type,
        date: {
          gte: new Date(actionDate.getTime() - 12 * 3600 * 1000),
          lte: new Date(actionDate.getTime() + 12 * 3600 * 1000),
        },
      },
    });

    if (existing) {
      return { success: false, error: 'Corporate action already exists for this date' };
    }

    await prisma.transaction.create({
      data: {
        date: actionDate,
        symbol: normalizedSymbol,
        type,
        quantity: 0,
        price: 0,
        splitRatio: ratio,
        description,
        orderId: `CORP-${normalizedSymbol}-${cleanDateStr}-${type}-${ratio}`,
        importBatchId: null,
      },
    });

    corpActionsLogger.info(`Added ${type} ${ratio}:1 for ${normalizedSymbol} on ${cleanDateStr}`);
    return { success: true };
  } catch (error) {
    corpActionsLogger.error('Error adding action:', error);
    return { success: false, error: (error as Error).message };
  }
}

// ============================================================================
// Portfolio Corporate Actions Processing (Upstox primary + NSE fallback)
// ============================================================================

/**
 * Process corporate actions for portfolio symbols.
 * Uses Upstox Fundamentals API as primary source by ISIN (concurrent, BSE-aware),
 * falling back to NSE API only when ISIN lookup or Upstox fetch fails.
 */
export async function processCorporateActions(
  fromDate?: Date,
  toDate?: Date
): Promise<CorporateActionResult> {
  const details: string[] = [];

  const startDate = fromDate || subDays(new Date(), 30);
  const endDate = toDate || addDays(new Date(), 30);
  const startDateStr = format(startDate, 'yyyy-MM-dd');
  const endDateStr = format(endDate, 'yyyy-MM-dd');

  try {
    const { symbols, wasHeldBefore } = await buildHeldBeforeChecker();

    if (symbols.length === 0) {
      return {
        success: true,
        message: 'No portfolio symbols to check',
        actionsAdded: 0,
      };
    }

    corpActionsLogger.info(
      `Checking corporate actions for ${symbols.length} portfolio symbols from ${startDateStr} to ${endDateStr}`
    );
    details.push(`Portfolio symbols: ${symbols.length}`);
    details.push(`Date range: ${startDateStr} to ${endDateStr}`);

    // Load both NSE and BSE instrument masters once for ISIN lookup
    await ensureInstrumentMaster(true);

    let actionsAdded = 0;
    const unhandledSymbols = new Set<string>();

    // Primary check: Upstox Fundamentals API with bounded concurrency
    await withConcurrency(
      symbols,
      async (symbol) => {
        const instData = await getInstrumentData(symbol, true);
        if (!instData?.isin) {
          unhandledSymbols.add(symbol);
          return;
        }

        const res = await fetchCorporateActionsByISIN(instData.isin);
        if (!res.ok) {
          unhandledSymbols.add(symbol);
          return;
        }

        for (const event of res.events) {
          const { type, ratio, dateStr } = parseUpstoxCorporateAction(event);
          if (!type || ratio <= 0 || ratio === 1 || !dateStr) continue;
          if (dateStr < startDateStr || dateStr > endDateStr) continue;

          // Record in ScreenerCorporateAction too so the screener benefits immediately
          await prisma.screenerCorporateAction.upsert({
            where: { symbol_exDate_type: { symbol, exDate: dateStr, type } },
            create: { symbol, isin: instData.isin, exDate: dateStr, type, ratio, source: 'upstox' },
            update: { ratio, isin: instData.isin },
          }).catch(() => {});

          if (!wasHeldBefore(symbol, dateStr)) continue;

          const addRes = await addCorporateAction(
            symbol,
            dateStr,
            type,
            ratio,
            'Auto-synced from Upstox'
          );
          if (addRes.success) {
            actionsAdded++;
            details.push(`[Upstox] Added: ${symbol} ${type} ${ratio}:1 on ${dateStr}`);
          } else if (addRes.error !== 'Corporate action already exists for this date') {
            details.push(`[Upstox] Failed: ${symbol} - ${addRes.error}`);
          }
        }
      },
      5,
      50,
      150
    );

    // Secondary fallback: NSE Corporate Actions only for symbols lacking ISIN or failing Upstox fetch
    if (unhandledSymbols.size > 0) {
      corpActionsLogger.info(
        `Checking NSE fallback for ${unhandledSymbols.size} symbols without Upstox resolution`
      );
      try {
        const nseActions = await fetchNSECorporateActions(startDate, endDate);
        if (nseActions && nseActions.length > 0) {
          for (const action of nseActions) {
            const sym = action.symbol.toUpperCase();
            if (!unhandledSymbols.has(sym)) continue;

            const { type, ratio } = parseSplitBonusRatio(action.subject);
            if (!type || ratio <= 0 || ratio === 1) continue;

            const dateStr = parseNSEDateToStr(action.exDate);
            if (!dateStr || dateStr < startDateStr || dateStr > endDateStr) continue;
            if (!wasHeldBefore(sym, dateStr)) continue;

            const result = await addCorporateAction(
              sym,
              dateStr,
              type,
              ratio,
              `Auto-synced from NSE: ${action.subject}`
            );
            if (result.success) {
              actionsAdded++;
              details.push(`[NSE] Added: ${sym} ${type} ${ratio}:1 on ${dateStr}`);
            } else if (result.error !== 'Corporate action already exists for this date') {
              details.push(`[NSE] Failed: ${sym} - ${result.error}`);
            }
          }
        }
      } catch (nseErr) {
        corpActionsLogger.warn('NSE fallback corporate actions fetch failed:', nseErr);
      }
    }

    corpActionsLogger.info(`Corporate actions sync complete. Added ${actionsAdded} new actions.`);
    details.push(`Total new actions added: ${actionsAdded}`);

    if (actionsAdded > 0) {
      corpActionsLogger.info('Triggering portfolio recalculation...');
      await triggerRecalculatePortfolio();
      details.push('Portfolio recalculation triggered');
    }

    return {
      success: true,
      message:
        actionsAdded > 0
          ? `Successfully added ${actionsAdded} corporate action(s)`
          : 'No new corporate actions to add',
      actionsAdded,
      details,
    };
  } catch (error) {
    corpActionsLogger.error('Error in processCorporateActions:', error);
    return {
      success: false,
      message: `Error processing corporate actions: ${(error as Error).message}`,
      actionsAdded: 0,
      details,
    };
  }
}

// ============================================================================
// Screener Universe Rotating Shard Sync (Upstox Fundamentals API)
// ============================================================================

/**
 * Sync corporate actions for a deterministic shard of the entire NSE screener universe.
 * Designed to run inside the 5:00 AM IST cron (~400 stocks/day across 9 shards = full
 * ~3,600-stock coverage every ~9 days), staying well under Upstox's 2,000 req/30 min cap
 * and discovering announced splits/bonuses weeks before ex-date.
 */
export async function syncScreenerUniverseShard(
  shardIndex?: number,
  totalShards: number = 9
): Promise<UniverseShardSyncResult> {
  const today = todayIST();
  const minDateStr = daysAgo(30, today);
  const maxDateStr = daysAgo(-90, today); // 90 days ahead

  // Deterministic shard index based on day-of-year in IST
  let resolvedShard = shardIndex;
  if (resolvedShard === undefined || Number.isNaN(resolvedShard)) {
    const [y, m, d] = today.split('-').map(Number);
    const utcNow = Date.UTC(y, m - 1, d);
    const utcStart = Date.UTC(y, 0, 0);
    const dayOfYear = Math.floor((utcNow - utcStart) / 86_400_000);
    resolvedShard = dayOfYear % totalShards;
  }

  await ensureInstrumentMaster();
  const allSymbols = await getAllSymbols();
  const instrumentMap = await getAllInstrumentData(allSymbols);

  const universe: Array<{ symbol: string; isin: string }> = [];
  for (const [symbol, data] of instrumentMap) {
    if (data.key.startsWith('NSE_INDEX|')) continue;
    const isin = data.isin || data.key.split('|')[1] || '';
    if (!isin) continue;
    if (isin.startsWith('INF') && !isETFWhitelisted(symbol)) continue;
    universe.push({ symbol, isin });
  }

  universe.sort((a, b) => a.symbol.localeCompare(b.symbol));
  const shard =
    totalShards <= 1
      ? universe
      : universe.filter((_, idx) => idx % totalShards === resolvedShard);

  corpActionsLogger.info(
    `[UniverseShard] Syncing shard ${resolvedShard + 1}/${totalShards}: ${shard.length}/${universe.length} stocks`
  );

  let discovered = 0;
  let rateLimited = 0;
  let checked = 0;

  const result = await withConcurrency(
    shard,
    async (item) => {
      if (rateLimited >= 5) return; // Bail gracefully if Cloudflare/Upstox throttles

      const res = await fetchCorporateActionsByISIN(item.isin);
      checked++;

      if (res.rateLimited) {
        rateLimited++;
        return;
      }
      if (!res.ok || res.events.length === 0) return;

      for (const event of res.events) {
        const { type, ratio, dateStr } = parseUpstoxCorporateAction(event);
        if (!type || ratio <= 0 || ratio === 1 || !dateStr) continue;
        if (dateStr < minDateStr || dateStr > maxDateStr) continue;

        await prisma.screenerCorporateAction.upsert({
          where: {
            symbol_exDate_type: {
              symbol: item.symbol,
              exDate: dateStr,
              type,
            },
          },
          create: {
            symbol: item.symbol,
            isin: item.isin,
            exDate: dateStr,
            type,
            ratio,
            source: 'upstox',
          },
          update: {
            ratio,
            isin: item.isin,
          },
        });
        discovered++;
      }
    },
    3,
    100,
    250
  );

  corpActionsLogger.info(
    `[UniverseShard] Shard ${resolvedShard + 1}/${totalShards} done: checked=${checked}, discovered=${discovered}, rateLimited=${rateLimited}, errors=${result.errors.length}`
  );

  return {
    success: rateLimited < 5 && result.errors.length === 0,
    shardIndex: resolvedShard,
    totalShards,
    checked,
    discovered,
    rateLimited,
    errors: result.errors.slice(0, 10),
  };
}

// Backward compatibility alias for existing cron route / callers
export const processNSECorporateActions = processCorporateActions;
