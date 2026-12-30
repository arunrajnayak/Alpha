import 'server-only';
import { fetchMarketOverview } from '@/app/actions/market-overview';
import { prisma } from '@/lib/db';
import { getActiveHoldingsSummary } from '@/lib/finance';
import { getLastTradingDayPrices, readTradingSession } from '@/lib/trading-session';
import { hasValidToken } from '@/lib/upstox-client';
import { getPortfolioQuotes } from '@/lib/upstox/portfolio-quotes';
import { projectDashboard, projectLive, projectMarket, type MarketPrice } from './projections';

// Only expose these projections through the opt-in, read-only Pulse handler.
export async function readPulseLive() {
  const [positions, session] = await Promise.all([getActiveHoldingsSummary(), readTradingSession()]);
  const symbols = positions.map((p) => p.symbol);
  const prices = new Map<string, MarketPrice>();
  // Never use the owner dashboard's cost-basis fallback for missing quotes.
  if (session.useHistoricalData) {
    const { lastDayPrices, previousDayPrices } = await getLastTradingDayPrices(symbols);
    for (const [symbol, row] of lastDayPrices) {
      prices.set(symbol, { price: row.close, previousClose: previousDayPrices.get(symbol)?.close });
    }
  } else if (symbols.length && (await hasValidToken())) {
    const { quotes } = await getPortfolioQuotes(symbols, { preOpen: session.isPreOpen, includeDetails: true });
    for (const [symbol, quote] of quotes) {
      prices.set(symbol, { price: quote.last_price, previousClose: quote.previous_close });
    }
  }
  return projectLive(positions, prices, session.marketStatus);
}

export async function readPulseMarket() {
  const overview = await fetchMarketOverview('NIFTY Total Market');
  if (!overview?.constituents.length) return null;
  // Manual sector overrides can contain owner-specific labels.
  const sectors = await prisma.sectorMapping.findMany({
    where: { source: 'upstox' },
    select: { symbol: true, sector: true },
  });
  return projectMarket(overview, new Map(sectors.map((row) => [row.symbol, row.sector])));
}

export async function readPulseDashboard() {
  const rows = await prisma.dailyPortfolioSnapshot.findMany({
    orderBy: { date: 'asc' },
    select: {
      date: true,
      portfolioNAV: true,
      niftyNAV: true,
      nifty500Momentum50NAV: true,
      niftyMidcap100NAV: true,
      niftySmallcap250NAV: true,
      niftyMicrocap250NAV: true,
      dailyReturn: true,
      drawdown: true,
      xirr: true,
      cagr: true,
    },
  });
  return projectDashboard(rows);
}
