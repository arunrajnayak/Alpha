import { todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';

type Candle = { symbol: string; date: Date; close: number };

// Legacy StockHistory saved IST midnight, newer imports save the same
// calendar day at UTC midnight. Neither is a previous-session fallback.
export function historyKeys(day: string) {
  return [utcMidnightOfISTDate(day), new Date(day + 'T00:00:00+05:30')];
}

export function historyCollector(resolve: (symbol: string) => string) {
  const rows = new Map<string, Candle & { priority: number }>();
  return {
    add(row: Candle) {
      if (!(row.close > 0 && Number.isFinite(row.close))) return;
      const symbol = resolve(row.symbol);
      const day = todayISTYmd(row.date);
      const date = utcMidnightOfISTDate(day);
      const priority = Number(symbol === row.symbol) * 2 + Number(+date === +row.date);
      const key = symbol + ':' + day;
      if ((rows.get(key)?.priority ?? -1) < priority) {
        rows.set(key, { symbol, date, close: row.close, priority });
      }
    },
    values: () => [...rows.values()],
  };
}

// Screener candles are back-adjusted. Restore the historical per-share
// close before comparing it to executions recorded in that day's units.
export function screenerClose(
  close: number,
  day: string,
  actions: { exDate: string; ratio: number; appliedAt: Date | null }[],
  demergers: { exDate: string; ratio: number }[],
) {
  for (const action of actions) {
    if (action.exDate <= day) continue;
    if (!action.appliedAt || !(action.ratio > 0)) return null;
    close *= action.ratio;
  }
  for (const event of demergers) {
    if (event.exDate > day) close /= event.ratio;
  }
  return close > 0 && Number.isFinite(close) ? close : null;
}
