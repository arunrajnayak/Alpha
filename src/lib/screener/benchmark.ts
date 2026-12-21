import type { prisma } from '@/lib/db';

type FetchBenchmark = () => Promise<{ candles: { timestamp: string; close: number }[] }>;

export async function loadNiftyReturns(
  db: Pick<typeof prisma, 'indexHistory'>,
  asOf?: string,
  refresh?: FetchBenchmark,
) {
  const rows = await db.indexHistory.findMany({
    where: { symbol: 'NIFTY50' },
    orderBy: { date: 'asc' },
    select: { date: true, close: true },
  });
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  const prices = new Map<string, number>();
  for (const row of rows) {
    const date = formatter.format(row.date);
    if (row.close > 0 && (!asOf || date <= asOf)) prices.set(date, row.close);
  }

  // The portfolio index sync may lag the daily screener. Supplement in memory
  // without changing the portfolio's stored NAV or historical benchmark data.
  if (asOf && refresh && (!prices.has(asOf) || prices.size < 252)) {
    const { candles } = await refresh();
    for (const c of candles) {
      const day = c.timestamp.slice(0, 10);
      if (day <= asOf && c.close > 0) prices.set(day, c.close);
    }
  }
  if (asOf && !prices.has(asOf)) throw new Error(`Missing NIFTY50 close for ${asOf}`);
  const returns = new Map<string, number>();
  let previous = 0;
  for (const date of [...prices.keys()].sort()) {
    const close = prices.get(date)!;
    if (previous > 0) returns.set(date, (close - previous) / previous);
    previous = close;
  }
  if (returns.size < 20) throw new Error('Insufficient NIFTY50 history for Hybrid ranking');
  return returns;
}
