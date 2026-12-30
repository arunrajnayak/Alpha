// Pure projections for the server reader. Never spread source objects into Pulse data.
import type { DailyPortfolioSnapshot } from '@prisma/client';
import type { MarketOverviewData } from '@/app/actions/market-overview';
import type { MarketStatus } from '@/app/actions/live';

type Position = { symbol: string; quantity: number };
export type MarketPrice = { price: number; previousClose?: number };
const positive = (value: number | undefined | null): value is number =>
  value != null && Number.isFinite(value) && value > 0;

export function projectLive(
  positions: readonly Position[],
  prices: ReadonlyMap<string, MarketPrice>,
  marketStatus: MarketStatus
) {
  const rows = positions
    .map(({ symbol, quantity }) => {
      const quote = prices.get(symbol);
      const price = positive(quote?.price) ? quote.price : null;
      const previous = quote?.previousClose;
      const change = price !== null && positive(previous) ? price - previous : null;
      return {
        symbol,
        price,
        change,
        changePercent: change !== null && positive(previous) ? (change / previous) * 100 : null,
        value: price !== null && positive(quantity) ? price * quantity : null,
      };
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol, 'en'));

  // Missing prices must not inflate every other holding's weight.
  const total = rows.reduce((sum, row) => sum + (row.value ?? NaN), 0);
  const holdings = rows.map(({ symbol, price, change, changePercent, value }) => ({
    symbol,
    price,
    change,
    changePercent,
    weightPercent: positive(total) && value !== null ? (value / total) * 100 : null,
  }));
  return {
    marketStatus,
    holdings,
    advances: holdings.filter((h) => h.change !== null && h.change > 0).length,
    declines: holdings.filter((h) => h.change !== null && h.change < 0).length,
  };
}

export function projectMarket(data: MarketOverviewData, mapping: ReadonlyMap<string, string> = new Map()) {
  const sectors = new Map<string, { sum: number; count: number }>();
  for (const quote of data.constituents) {
    const name = mapping.get(quote.symbol);
    if (!name || !positive(quote.lastPrice) || !Number.isFinite(quote.changePercent)) continue;
    const aggregate = sectors.get(name) ?? { sum: 0, count: 0 };
    aggregate.sum += quote.changePercent;
    aggregate.count++;
    sectors.set(name, aggregate);
  }
  return {
    sectors: Array.from(sectors, ([name, { sum, count }]) => ({ name, count, meanPercent: sum / count })).sort(
      (a, b) => b.meanPercent - a.meanPercent
    ),
    name: data.indexName,
    value: data.indexValue,
    change: data.indexChange,
    changePercent: data.indexChangePercent,
    advancing: data.advancing,
    declining: data.declining,
    unchanged: data.unchanged,
    constituents: data.constituents.map(({ symbol, name, lastPrice, change, changePercent }) => ({
      symbol,
      name,
      lastPrice,
      change,
      changePercent,
    })),
  };
}

const series = {
  portfolio: 'portfolioNAV',
  nifty: 'niftyNAV',
  momentum: 'nifty500Momentum50NAV',
  midcap: 'niftyMidcap100NAV',
  smallcap: 'niftySmallcap250NAV',
  microcap: 'niftyMicrocap250NAV',
} as const;
type Level = (typeof series)[keyof typeof series];
type Observation = Pick<DailyPortfolioSnapshot, Level | 'date' | 'dailyReturn' | 'drawdown' | 'xirr' | 'cagr'>;

function percentage(value: number | null) {
  return value !== null && Number.isFinite(value) ? value * 100 : null;
}

// Each benchmark begins at its first positive observation. Never fill gaps with NAV.
export function projectDashboard(rows: readonly Observation[]) {
  const bases = new Map<Level, number>();
  function normalize(row: Observation, key: Level) {
    const value = row[key];
    if (!positive(value)) return null;
    const base = bases.get(key) ?? value;
    bases.set(key, base);
    return (value / base) * 100;
  }
  return rows.map((row) => ({
    date: row.date.toISOString().slice(0, 10),
    portfolio: normalize(row, series.portfolio),
    nifty: normalize(row, series.nifty),
    momentum: normalize(row, series.momentum),
    midcap: normalize(row, series.midcap),
    smallcap: normalize(row, series.smallcap),
    microcap: normalize(row, series.microcap),
    returnPercent: percentage(row.dailyReturn),
    drawdownPercent: percentage(row.drawdown),
    xirrPercent: percentage(row.xirr),
    cagrPercent: percentage(row.cagr),
  }));
}
