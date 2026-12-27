'use server';

import { unstable_cache } from 'next/cache';
import { chunkArray, prisma } from '@/lib/db';
import { getSymbolResolver } from '@/lib/amfi';
import { todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
import { resolveLastTradingDay } from '@/lib/screener/dates';
import { buildSplitAdjustedPriceMap, shiftYmd, type ResolvedTx } from '@/lib/finance/contributors-calc';
import { calculateImpact, trackRebalances } from '@/lib/finance/rebalance-impact';

// Keep Turso requests bounded while avoiding a round trip per sequential batch.
async function* readBatches<T, R>(batches: T[][], read: (batch: T[]) => Promise<R[]>) {
  for (const group of chunkArray(batches, 4)) {
    const results = await Promise.all(group.map(read));
    for (const rows of results) yield rows;
  }
}

async function loadImpact() {
  const [asOf, trades, mappings] = await Promise.all([
    resolveLastTradingDay(),
    prisma.transaction.findMany({
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      select: {
        date: true,
        symbol: true,
        type: true,
        newSymbol: true,
        splitRatio: true,
        quantity: true,
        price: true,
      },
    }),
    prisma.symbolMapping.findMany({ select: { oldSymbol: true, newSymbol: true } }),
  ]);
  if (!trades.some((t) => t.type === 'SELL')) return calculateImpact([], new Map(), [], asOf);
  const aliases = [
    ...trades.flatMap((t) =>
      t.type === 'SYMBOL_CHANGE' && t.newSymbol ? [{ oldSymbol: t.symbol, newSymbol: t.newSymbol }] : [],
    ),
    ...mappings,
  ];
  const resolve = getSymbolResolver(aliases);
  const transactions = trades.map((t) => ({ ...t, symbol: resolve(t.symbol), ymd: todayISTYmd(t.date) }));
  const needed = new Set(transactions.map((t) => t.symbol));
  const symbols = new Set(needed);
  for (const s of [...aliases.flatMap((m) => [m.oldSymbol, m.newSymbol]), ...trades.map((t) => t.symbol)]) {
    if (needed.has(resolve(s))) symbols.add(s);
  }
  const actions: ResolvedTx[] = transactions.filter(
    (t) => (t.type === 'SPLIT' || t.type === 'BONUS') && t.ymd <= asOf && needed.has(t.symbol),
  );
  const supplemental: ResolvedTx[] = [];
  // The portfolio ledger may stop recording actions once a stock is sold.
  const corporateBatches = readBatches(chunkArray([...symbols]), (batch) =>
    prisma.screenerCorporateAction.findMany({
      select: { symbol: true, exDate: true, type: true, ratio: true },
      where: { symbol: { in: batch }, exDate: { gte: transactions[0].ymd, lte: asOf } },
    }),
  );
  for await (const extras of corporateBatches) {
    for (const a of extras) {
      const symbol = resolve(a.symbol);
      if (
        actions.some(
          (t) =>
            t.symbol === symbol &&
            t.type === a.type &&
            (t.ymd === a.exDate ||
              (t.splitRatio === a.ratio &&
                t.ymd >= shiftYmd(a.exDate, -14) &&
                t.ymd <= shiftYmd(a.exDate, 21))),
        )
      )
        continue;
      const action = {
        symbol,
        type: a.type,
        splitRatio: a.ratio,
        date: utcMidnightOfISTDate(a.exDate),
        ymd: a.exDate,
        newSymbol: null,
        quantity: 0,
        price: 0,
      };
      actions.push(action);
      supplemental.push(action);
    }
  }
  const events = trackRebalances([...transactions, ...supplemental], asOf);
  if (!events.length) return calculateImpact([], new Map(), [], asOf);

  // Only request the closing prices each individual comparison needs.
  const dates = new Map<string, Set<string>>();
  function include(symbol: string, day: string) {
    if (!dates.has(symbol)) dates.set(symbol, new Set());
    dates.get(symbol)!.add(day);
  }
  for (const event of events) {
    const ends = new Set<string>();
    for (const p of event.portions) {
      if (p.sale === null) include(p.symbol, p.end);
      ends.add(p.end);
    }
    for (const day of ends) {
      for (const stock of event.exited) include(stock.symbol, day);
    }
  }
  // Include nearby prices so the shared adjustment helper can distinguish
  // already adjusted history from a raw price drop on the ex-date.
  for (const a of actions) {
    if (!dates.has(a.symbol)) continue;
    for (let offset = -21; offset <= 14; offset++) {
      const day = shiftYmd(a.ymd, offset);
      if (day <= asOf) include(a.symbol, day);
    }
  }
  const history = new Map<string, { symbol: string; date: Date; close: number }>();
  const requests = [...symbols].flatMap((symbol) =>
    chunkArray([...(dates.get(resolve(symbol)) ?? [])].map(utcMidnightOfISTDate)).map((days) => ({
      symbol,
      date: { in: days },
    })),
  );
  const priceBatches = readBatches(chunkArray(requests, 16), (batch) =>
    prisma.stockHistory.findMany({
      where: { OR: batch },
      select: { symbol: true, date: true, close: true },
    }),
  );
  for await (const rows of priceBatches) {
    for (const row of rows) {
      const symbol = resolve(row.symbol);
      const key = symbol + row.date.toISOString();
      if (!history.has(key) || symbol === row.symbol) history.set(key, { ...row, symbol });
    }
  }
  const prices = buildSplitAdjustedPriceMap([...history.values()], actions, new Map());
  return calculateImpact(events, prices, actions, asOf);
}

const cachedImpact = unstable_cache(loadImpact, ['rebalance-impact-v2'], {
  revalidate: 300,
  tags: ['portfolio-data', 'transactions'],
});

export async function fetchRebalanceImpact() {
  return cachedImpact();
}
