/**
 * One-time historical corporate-action backfill for traded portfolio symbols
 * using Upstox's fundamentals corporate-actions endpoint.
 *
 * Fetches full SPLIT/BONUS history for every symbol present in `Transaction`
 * (since the earliest transaction date) and upserts into `ScreenerCorporateAction`.
 * For historical events where `ScreenerPrice` is already smooth (no ~ratio drop
 * across the ex-date), sets `appliedAt` so the screener never double-adjusts.
 *
 * Usage:
 *   npx tsx scripts/backfill-portfolio-corporate-actions.ts --dry-run
 *   npx tsx scripts/backfill-portfolio-corporate-actions.ts
 *   npx tsx scripts/backfill-portfolio-corporate-actions.ts --symbol=KOTAKBANK
 */

import { config } from 'dotenv';
config({ path: '.env.local' });
config({ path: '.env' });

import { prisma } from './lib/db';

const DRY_RUN = process.argv.includes('--dry-run');
const ONLY_SYMBOL = process.argv
  .find((a) => a.startsWith('--symbol='))
  ?.slice('--symbol='.length)
  .toUpperCase();
const CONCURRENCY = 3;
const STAGGER_MS = 150;

interface UpstoxEvent {
  name?: string;
  expiry_date?: string;
  ratio?: string;
  event_details?: { name: string; value: string }[];
}

function getAccessToken(): string {
  const token = process.env.UPSTOX_ANALYTICS_TOKEN;
  if (!token) throw new Error('Missing UPSTOX_ANALYTICS_TOKEN in env');
  return token;
}

function istYmd(date: Date): string {
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function parseCleanFloat(val: string | undefined): number {
  if (!val) return NaN;
  const m = val.match(/\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
}

function parseDateStrToISO(dateStr: string | undefined): string | null {
  if (!dateStr || dateStr === '-') return null;
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const match = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (!match) return null;
  const day = match[1].padStart(2, '0');
  const monthMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const month = monthMap[match[2].toLowerCase().slice(0, 3)];
  return month ? `${match[3]}-${month}-${day}` : null;
}

function parseUpstoxCorporateAction(event: UpstoxEvent): {
  type: 'SPLIT' | 'BONUS' | null;
  ratio: number;
  dateStr: string | null;
} {
  const eventName = (event.name || '').toLowerCase();
  let rawDate = event.expiry_date;
  if (event.event_details) {
    const ex = event.event_details.find((d) => /ex\s+(split|bonus|dividend)\s+date/i.test(d.name));
    if (ex?.value) rawDate = ex.value;
  }
  const dateStr = parseDateStrToISO(rawDate);

  if (eventName === 'split') {
    if (event.event_details) {
      const oldFv = event.event_details.find((d) => /old\s+face\s+value/i.test(d.name));
      const newFv = event.event_details.find((d) => /new\s+face\s+value/i.test(d.name));
      if (oldFv && newFv) {
        const o = parseCleanFloat(oldFv.value);
        const n = parseCleanFloat(newFv.value);
        if (o > 0 && n > 0 && o !== n) return { type: 'SPLIT', ratio: o / n, dateStr };
      }
    }
    if (event.ratio) {
      const m = event.ratio.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
      if (m) {
        const a = parseFloat(m[1]);
        const b = parseFloat(m[2]);
        if (a > 0 && b > 0 && a !== b) return { type: 'SPLIT', ratio: Math.max(a, b) / Math.min(a, b), dateStr };
      }
    }
  } else if (eventName === 'bonus') {
    if (event.ratio) {
      const m = event.ratio.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
      if (m) {
        const bonusShares = parseFloat(m[1]);
        const heldShares = parseFloat(m[2]);
        if (bonusShares > 0 && heldShares > 0) {
          return { type: 'BONUS', ratio: (heldShares + bonusShares) / heldShares, dateStr };
        }
      }
    }
  }
  return { type: null, ratio: 1, dateStr };
}

async function fetchEvents(isin: string, token: string): Promise<{ ok: boolean; rateLimited?: boolean; events: UpstoxEvent[] }> {
  const url = `https://api.upstox.com/v2/fundamentals/${encodeURIComponent(isin)}/corporate-actions`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) return { ok: true, events: [] };
  if (res.status === 429) return { ok: false, rateLimited: true, events: [] };
  if (!res.ok) return { ok: false, events: [] };
  const json = await res.json();
  return { ok: true, events: json.data || [] };
}

async function isScreenerAlreadyAdjusted(symbol: string, exDate: string, ratio: number): Promise<boolean> {
  const [pre, post] = await Promise.all([
    prisma.screenerPrice.findFirst({
      where: { symbol, date: { lt: exDate } },
      orderBy: { date: 'desc' },
      select: { close: true },
    }),
    prisma.screenerPrice.findFirst({
      where: { symbol, date: { gte: exDate } },
      orderBy: { date: 'asc' },
      select: { close: true },
    }),
  ]);
  // If there are no pre-exDate screener candles, nothing needs flushing.
  if (!pre || !post || post.close <= 0) return true;
  const priceRatio = pre.close / post.close;
  // Already adjusted if closer to 1.0 than to the corporate action ratio.
  return Math.abs(priceRatio - 1) < Math.abs(priceRatio - ratio);
}

async function withConcurrency<T>(
  items: T[],
  concurrency: number,
  staggerMs: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      await fn(items[i]);
    }
  }
  const workers: Promise<void>[] = [];
  for (let w = 0; w < Math.min(concurrency, items.length); w++) {
    if (w > 0) await new Promise((r) => setTimeout(r, staggerMs));
    workers.push(worker());
  }
  await Promise.all(workers);
}

async function main() {
  const token = getAccessToken();
  const today = istYmd(new Date());

  const [txRows, mappings, screenerKeys, msKeys, amfiRows, existingRows] = await Promise.all([
    prisma.transaction.findMany({
      select: { symbol: true, date: true, type: true, newSymbol: true },
      orderBy: { date: 'asc' },
    }),
    prisma.symbolMapping.findMany({ select: { oldSymbol: true, newSymbol: true } }),
    prisma.$queryRaw<{ symbol: string; instrumentKey: string }[]>`
      SELECT symbol, instrumentKey FROM ScreenerPrice GROUP BY symbol
    `,
    prisma.$queryRaw<{ symbol: string; instrumentKey: string }[]>`
      SELECT symbol, instrumentKey FROM MomentumScore GROUP BY symbol
    `,
    prisma.aMFIClassification.findMany({ select: { symbol: true, isin: true } }),
    prisma.screenerCorporateAction.findMany({
      select: { symbol: true, exDate: true, type: true, appliedAt: true },
    }),
  ]);

  if (txRows.length === 0) return;
  const minDate = istYmd(txRows[0].date);

  const aliasMap = new Map<string, string>();
  for (const m of mappings) aliasMap.set(m.oldSymbol, m.newSymbol);
  for (const t of txRows) {
    if (t.type === 'SYMBOL_CHANGE' && t.newSymbol) aliasMap.set(t.symbol, t.newSymbol);
  }
  const resolve = (s: string) => {
    let cur = s;
    const seen = new Set<string>();
    while (aliasMap.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = aliasMap.get(cur)!;
    }
    return cur;
  };

  const isinBySymbol = new Map<string, string>();
  for (const r of amfiRows) {
    if (r.isin) isinBySymbol.set(resolve(r.symbol), r.isin);
  }
  for (const r of msKeys) {
    const isin = r.instrumentKey.split('|')[1];
    if (isin) isinBySymbol.set(resolve(r.symbol), isin);
  }
  for (const r of screenerKeys) {
    const isin = r.instrumentKey.split('|')[1];
    if (isin) isinBySymbol.set(resolve(r.symbol), isin);
  }

  const existingApplied = new Set(
    existingRows.filter((r) => r.appliedAt !== null).map((r) => `${r.symbol}:${r.exDate}:${r.type}`),
  );

  let symbols = [...new Set(txRows.map((t) => resolve(t.symbol)))].sort();
  if (ONLY_SYMBOL) symbols = symbols.filter((s) => s === ONLY_SYMBOL);

  console.log(`\nChecking historical corporate actions for ${symbols.length} symbol(s) (${minDate}..${today})${DRY_RUN ? ' (DRY RUN)' : ''}\n`);

  let rateLimited = 0;
  let noIsin = 0;
  let discovered = 0;
  let skippedApplied = 0;
  let errors = 0;

  await withConcurrency(symbols, CONCURRENCY, STAGGER_MS, async (symbol) => {
    if (rateLimited >= 5) return;
    const isin = isinBySymbol.get(symbol);
    if (!isin) {
      noIsin++;
      return;
    }

    try {
      const res = await fetchEvents(isin, token);
      if (res.rateLimited) {
        rateLimited++;
        return;
      }
      if (!res.ok) {
        errors++;
        return;
      }

      for (const event of res.events) {
        const { type, ratio, dateStr } = parseUpstoxCorporateAction(event);
        if (!type || ratio <= 0 || ratio === 1 || !dateStr) continue;
        if (dateStr < minDate || dateStr > today) continue;

        const key = `${symbol}:${dateStr}:${type}`;
        if (existingApplied.has(key)) {
          skippedApplied++;
          continue;
        }

        const alreadyAdjusted = await isScreenerAlreadyAdjusted(symbol, dateStr, ratio);
        const appliedAt = alreadyAdjusted ? new Date() : null;
        discovered++;
        console.log(
          `  ${symbol} ${type} ${ratio}:1 ex=${dateStr} (isin=${isin}, appliedAt=${appliedAt ? 'auto' : 'null'})` +
            (DRY_RUN ? ' [dry-run]' : ''),
        );

        if (!DRY_RUN) {
          await prisma.screenerCorporateAction.upsert({
            where: { symbol_exDate_type: { symbol, exDate: dateStr, type } },
            create: { symbol, isin, exDate: dateStr, type, ratio, source: 'upstox', appliedAt },
            update: { isin, ratio, ...(appliedAt ? { appliedAt } : {}) },
          });
        }
      }
    } catch (err) {
      errors++;
      console.error(`  [ERROR] ${symbol}: ${(err as Error).message}`);
    }
  });

  console.log(`\nDone.`);
  console.log(`  ${DRY_RUN ? 'Would upsert' : 'Upserted'}:       ${discovered}`);
  console.log(`  Already applied:    ${skippedApplied}`);
  console.log(`  No ISIN found:      ${noIsin}`);
  console.log(`  Rate-limited (429): ${rateLimited}`);
  console.log(`  Errors:             ${errors}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
