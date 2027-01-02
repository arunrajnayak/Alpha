import 'server-only';

import { chunkArray, prisma } from '@/lib/db';
import { getInstrumentKeys } from '@/lib/instrument-service';
import { logger } from '@/lib/logger';
import { todayISTYmd } from '@/lib/tz';
import { subDays } from 'date-fns';

const log = logger.scope('PortfolioInstruments');
const recentKeys = new Map<string, { key: string; expires: number }>();

// The daily screener persists NSE keys alongside its candles. Read only recent
// mappings, since a rename or corporate action can invalidate an older ISIN.
export async function getPortfolioInstrumentKeys(symbols: string[]) {
  const result = new Map<string, string>();
  const missing: string[] = [];
  const now = Date.now();
  for (const symbol of new Set(symbols)) {
    const cached = recentKeys.get(symbol);
    if (cached && cached.expires > now) result.set(symbol, cached.key);
    else missing.push(symbol);
  }
  if (!missing.length) return result;

  const since = todayISTYmd(subDays(new Date(now), 7));
  const today = todayISTYmd(new Date(now));
  await Promise.all(chunkArray(missing).map(async chunk => {
    try {
      const prices = await prisma.screenerPrice.findMany({
        where: { symbol: { in: chunk }, date: { gte: since, lte: today } },
        orderBy: { date: 'desc' },
        select: { symbol: true, instrumentKey: true },
      });
      const seen = new Set<string>();
      for (const { symbol, instrumentKey } of prices) {
        if (seen.has(symbol)) continue;
        seen.add(symbol);
        if (/^NSE_EQ\|IN[A-Z0-9]{9}\d$/.test(instrumentKey)) result.set(symbol, instrumentKey);
      }
    } catch (error) {
      log.warn('Could not read screener keys, using instrument master', error);
    }
  }));

  const unresolved = missing.filter(symbol => !result.has(symbol));
  if (unresolved.length) {
    try {
      for (const [symbol, key] of await getInstrumentKeys(unresolved)) result.set(symbol, key);
    } catch (error) {
      if (!result.size) throw error;
      log.warn('Instrument master unavailable for remaining symbols', error);
    }
  }
  for (const symbol of missing) {
    const key = result.get(symbol);
    if (!key) continue;
    if (recentKeys.size >= 4096) recentKeys.clear();
    recentKeys.set(symbol, { key, expires: now + 30 * 60_000 });
  }
  return result;
}
