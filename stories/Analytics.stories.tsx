import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PortfolioHolding } from '@/lib/types';
import type { ChartInterval, ChartPeriod } from '@/lib/chart-types';
import EquityCurve from '@/components/portfolio/EquityCurve';
import HoldingsTable from '@/components/portfolio/HoldingsTable';
import HistoricalHoldingsTable from '@/components/portfolio/HistoricalHoldingsTable';
import DematReconciliationModal from '@/components/portfolio/DematReconciliationModal';
import ChartControls from '@/components/chart/ChartControls';
import InteractiveRangeChart from '@/components/stock/InteractiveRangeChart';
import ScreenerClient from '@/components/screener/ScreenerClient';
import { SearchSelect } from '@/components/ui/SearchSelect';
import DashboardLoading from '@/app/dashboard/loading';
import MarketLoading from '@/app/market/loading';
import StockLoading from '@/app/stock/[symbol]/loading';
import PortfolioLoading from '@/app/portfolio/loading';
import ScreenerLoading from '@/app/screener/loading';
import { initialRanks } from './fixtures/analytics';

const meta = { title: 'Alpha/Analytics', parameters: { nextjs: { appDirectory: true } } } satisfies Meta;
export default meta;

const candles = Array.from({ length: 400 }, (_, i) => ({
  date: new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10),
  open: i + 100,
  close: i + 102,
  high: i + 103,
  low: i + 99,
  volume: 2000,
}));
const positions: PortfolioHolding[] = Array.from({ length: 90 }, (_, i) => ({
  symbol: i === 0 ? 'LONG-SYNTHETIC-SYMBOL' : 'DEMO' + String(i).padStart(3, '0'),
  quantity: 1000,
  invested: 500000,
  price: 501 + i,
  currentValue: 501000 + i * 1000,
  pnl: 1000 + i * 1000,
  pnlPercent: (i + 1) / 5,
  marketCap: 35,
  marketCapCategory: 'Large',
  holdingPeriodDays: i,
  priceHistory: candles.slice(0, 10),
}));

export const Current: StoryObj = { render: () => <HoldingsTable holdings={positions.slice(0, 3)} /> };
export const Virtual: StoryObj = { render: () => <HoldingsTable holdings={positions} /> };
export const Masked: StoryObj = { render: () => <HoldingsTable holdings={positions.slice(0, 3)} privacyMode /> };
export const History: StoryObj = {
  render: () => (
    <HistoricalHoldingsTable
      holdings={positions.slice(0, 3).map((p) => ({
        ...p,
        currentPrice: p.price,
        totalPnl: -1200,
        realizedPnl: -1200,
        unrealizedPnl: 0,
        dividends: 0,
      }))}
    />
  ),
};

function Reconciliation() {
  const [open, setOpen] = useState(true);
  return (
    <DematReconciliationModal
      open={open}
      onClose={() => setOpen(false)}
      isLoading={false}
      error={null}
      onRefresh={() => {}}
      data={{
        items: [
          {
            symbol: 'DEMO',
            alphaQty: 1,
            dematQty: 2,
            deltaQty: 1,
            t1Qty: 1,
            pledgedQty: 0,
            alphaAvgPrice: 100,
            dematAvgPrice: 99,
            currentPrice: 120,
            alphaValue: 120,
            dematValue: 240,
            valueDiff: 120,
            status: 'discrepancy',
          },
        ],
        summary: {
          totalDematValue: 240,
          totalAlphaValue: 120,
          netDifferenceValue: 120,
          totalDematStocks: 1,
          totalAlphaStocks: 1,
          matchedCount: 0,
          discrepancyCount: 1,
          missingInAlphaCount: 0,
          missingInDematCount: 0,
          totalT1Shares: 1,
          totalPledgedShares: 0,
          lastSyncedAt: '2025-01-01',
        },
      }}
    />
  );
}
export const Demat = { render: () => <Reconciliation /> };

function Charts() {
  const [interval, setIntervalValue] = useState<ChartInterval>('day');
  const [period, setPeriod] = useState<ChartPeriod | null>('1Y');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  return (
    <div className="page-stack">
      <ChartControls
        interval={interval}
        onIntervalChange={setIntervalValue}
        period={period}
        onPeriodChange={setPeriod}
      />
      <InteractiveRangeChart
        symbol="DEMO"
        dailyCandles={candles}
        livePrice={501}
        previousClose={500}
        trades={[]}
        privacyMode={false}
      />
      <EquityCurve
        data={candles.map((c) => ({
          date: c.date,
          portfolioNAV: c.close,
          niftyNAV: 100,
          nifty500Momentum50NAV: null,
          niftyMidcap100NAV: null,
          niftySmallcap250NAV: null,
          niftyMicrocap250NAV: null,
          investedCapital: 400,
          totalEquity: 500,
        }))}
      />
      <SearchSelect
        items={positions.slice(1, 4)}
        label="Add stock"
        empty="No results"
        query={query}
        onQuery={setQuery}
        onSelect={(item) => setSelected(item.symbol)}
        describe={(item) => item.symbol}
      />
      <output>{selected}</output>
    </div>
  );
}
export const Ranges = { render: () => <Charts /> };
function Rankings() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <ScreenerClient initialData={initialRanks} />
    </QueryClientProvider>
  );
}
export const Screener = { render: () => <Rankings /> };
export const DashboardPending = { render: () => <DashboardLoading /> };
export const PortfolioPending = { render: () => <PortfolioLoading /> };
export const MarketPending = { render: () => <MarketLoading /> };
export const StockPending = { render: () => <StockLoading /> };
export const ScreenerPending = { render: () => <ScreenerLoading /> };

export const NoHistory = {
  render: () => (
    <InteractiveRangeChart
      symbol="EMPTY"
      dailyCandles={[]}
      livePrice={0}
      previousClose={null}
      trades={[]}
      privacyMode={false}
    />
  ),
};
