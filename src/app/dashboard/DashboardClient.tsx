'use client';

import { QueryFeedback } from '@/components/ui/QueryFeedback';
import { useDashboardData, usePeriodContributors, useWeeklySnapshotsLean } from '@/hooks/useQueries';
import { lazy, Suspense, use, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePrivacy } from '@/context/LiveDataContext';
import { ChartPie, History } from 'lucide-react';
import { MainChartCards, PnLSummaryCard, MetricsComboCard } from '@/components/portfolio/SummaryCards';
import { WinLossCard, AvgHoldingCard, AvgGainLossCard } from '@/components/portfolio/PortfolioStatsCards';
import MarketCapCard from '@/components/portfolio/MarketCapCard';
import TotalMarketCapCard from '@/components/portfolio/TotalMarketCapCard';
import ReturnsCard from '@/components/portfolio/ReturnsCard';
import TradeStatsHistoryModal, { TradeStatsHistorySkeleton } from '@/components/portfolio/TradeStatsHistoryModal';
import { ChartErrorBoundary } from '@/components/ui/ErrorBoundary';
import dynamic from 'next/dynamic';
import InViewChart from '@/components/ui/InViewChart';
import DashboardLoading from './loading';
import { DashboardLayout, DashboardPlaceholder, chartHeights } from './DashboardLayout';
import { useQuery } from '@tanstack/react-query';
import { fetchDashboardExits, fetchDashboardMonths, type fetchDashboardData } from '@/app/actions/queries';
import type { PeriodContributorsResponse } from '@/lib/types';
import type { StatsModalMetric } from '@/lib/finance/trade-stats-history';

const TradeStatsHistoryContent = lazy(() => import('@/components/portfolio/TradeStatsHistoryContent'));
function ContributorsLoading() {
  const { privacyMode } = usePrivacy();
  return <DashboardPlaceholder chart="ProfitContributorsCard" privacyMode={privacyMode} />;
}

const ProfitContributorsCard = dynamic(() => import('@/components/portfolio/ProfitContributorsCard'), {
  loading: ContributorsLoading,
});

function Contributors({
  privacyMode,
  onSymbolClick,
  initialData,
}: {
  privacyMode: boolean;
  onSymbolClick: (symbol: string) => void;
  initialData?: PeriodContributorsResponse | null;
}) {
  const { data, isPending } = usePeriodContributors(initialData ? { initialData } : undefined);
  return (
    <ProfitContributorsCard data={data} isLoading={isPending} privacyMode={privacyMode} onSymbolClick={onSymbolClick} />
  );
}

function StreamedContributors({
  promise,
  privacyMode,
  onSymbolClick,
}: {
  promise: Promise<PeriodContributorsResponse | null>;
  privacyMode: boolean;
  onSymbolClick: (symbol: string) => void;
}) {
  const initialData = use(promise);
  return (
    <Contributors
      privacyMode={privacyMode}
      onSymbolClick={onSymbolClick}
      initialData={initialData}
    />
  );
}

const SectorAllocationChart = dynamic(() => import('@/components/portfolio/SectorAllocationChart'), {
  loading: () => <DashboardPlaceholder chart="SectorAllocationChart" />,
  ssr: false,
});
const MarketCapHistoryModal = dynamic(() => import('@/components/portfolio/MarketCapHistoryModal'), {
  ssr: false,
});
const TotalMarketCapHistoryModal = dynamic(() => import('@/components/portfolio/TotalMarketCapHistoryModal'), {
  ssr: false,
});
const SectorHistoryModal = dynamic(() => import('@/components/portfolio/SectorHistoryModal'), {
  ssr: false,
});

type DashboardData = Awaited<ReturnType<typeof fetchDashboardData>>;

// Heavy chart components — lazy loaded and mounted in-view to prevent blocking page load
const DrawdownChart = dynamic(() => import('@/components/portfolio/DrawdownChart'), {
  loading: () => <DashboardPlaceholder chart="DrawdownChart" />,
  ssr: false,
});
const EquityCurve = dynamic(() => import('@/components/portfolio/EquityCurve'), {
  loading: () => <DashboardPlaceholder chart="EquityCurve" />,
  ssr: false,
});
const RunningAlphaChart = dynamic(() => import('@/components/portfolio/RunningAlphaChart'), {
  loading: () => <DashboardPlaceholder chart="RunningAlphaChart" />,
  ssr: false,
});
const DailyPnLChart = dynamic(() => import('@/components/portfolio/DailyPnLChart'), {
  loading: () => <DashboardPlaceholder chart="DailyPnLChart" />,
  ssr: false,
});
const RollingReturnsChart = dynamic(() => import('@/components/portfolio/RollingReturnsChart'), {
  loading: () => <DashboardPlaceholder chart="RollingReturnsChart" />,
  ssr: false,
});
const PerformanceHeatmap = dynamic(() => import('@/components/portfolio/CalendarHeatmap'), {
  loading: () => <DashboardPlaceholder chart="PerformanceHeatmap" />,
  ssr: false,
});
const MonthlyReturnsHeatmap = dynamic(() => import('@/components/portfolio/MonthlyReturnsHeatmap'), {
  loading: () => <DashboardPlaceholder chart="MonthlyReturnsHeatmap" />,
  ssr: false,
});
const ExitsScatterChart = lazy(() => import('@/components/exits/ExitsScatterChart'));
const InvestedVsCurrentChart = dynamic(() => import('@/components/portfolio/InvestedVsCurrentChart'), {
  loading: () => <DashboardPlaceholder chart="InvestedVsCurrentChart" />,
  ssr: false,
});
const XirrCagrChart = dynamic(() => import('@/components/portfolio/XirrCagrChart'), {
  loading: () => <DashboardPlaceholder chart="XirrCagrChart" />,
  ssr: false,
});
const PortfolioWaterfall = dynamic(() => import('@/components/portfolio/PortfolioWaterfall'), {
  loading: () => <DashboardPlaceholder chart="PortfolioWaterfall" />,
  ssr: false,
});
const TradeReturnHistogram = lazy(() => import('@/components/exits/TradeReturnHistogram'));

function ExitDetails({ children, fallback }: {
  children: (rows: Awaited<ReturnType<typeof fetchDashboardExits>>) => React.ReactNode;
  fallback: React.ReactNode;
}) {
  const query = useQuery({
    queryKey: ['dashboard', 'exits'], queryFn: () => fetchDashboardExits(), staleTime: 60_000,
  });
  const placeholder = (
    <>
      <span role="status" className="sr-only">Loading trade history…</span>
      {fallback}
    </>
  );
  if (query.isPending) return placeholder;
  if (!query.data) return <QueryFeedback label="trade history" retry={query.refetch} />;
  return <Suspense fallback={placeholder}>{children(query.data)}</Suspense>;
}

function MonthlyHistory({ data }: { data: React.ComponentProps<typeof MonthlyReturnsHeatmap>['data'] }) {
  const query = useQuery({
    queryKey: ['dashboard', 'months'], queryFn: () => fetchDashboardMonths(), staleTime: 60_000,
  });
  if (query.isPending) return <DashboardPlaceholder chart="MonthlyReturnsHeatmap" />;
  if (!query.data) return <QueryFeedback label="monthly returns" retry={query.refetch} />;
  return <MonthlyReturnsHeatmap data={data} monthlySnapshots={query.data} />;
}

interface DashboardClientProps {
  initialData?: DashboardData | null;
  contributorsPromise?: Promise<PeriodContributorsResponse | null>;
}

export default function DashboardClient({ initialData = null, contributorsPromise }: DashboardClientProps) {
  const {
    data,
    isPending: isLoading,
    isFetching,
    isError,
    refetch,
  } = useDashboardData(initialData ? { initialData } : undefined);
  const router = useRouter();
  const { privacyMode } = usePrivacy();
  const [statsModalMetric, setStatsModalMetric] = useState<StatsModalMetric | null>(null);
  const [sectorHistoryOpen, setSectorHistoryOpen] = useState(false);
  const [marketCapHistoryOpen, setMarketCapHistoryOpen] = useState(false);
  const [totalMcapHistoryOpen, setTotalMcapHistoryOpen] = useState(false);

  const anyHistoryModalOpen = sectorHistoryOpen || marketCapHistoryOpen || totalMcapHistoryOpen;
  const { data: weeklySnapshotsData } = useWeeklySnapshotsLean(anyHistoryModalOpen);
  const weeklySnapshots = weeklySnapshotsData ?? [];

  const chartData = useMemo(
    () =>
      (data?.chartData ?? []).map(
        ([
          date,
          portfolioNAV,
          niftyNAV,
          nifty500Momentum50NAV,
          niftyMidcap100NAV,
          niftySmallcap250NAV,
          niftyMicrocap250NAV,
          investedCapital,
          totalEquity,
          dailyPnL,
          dailyReturn,
          drawdown,
          xirr,
          cagr,
        ]) => ({
          date,
          portfolioNAV,
          niftyNAV,
          nifty500Momentum50NAV,
          niftyMidcap100NAV,
          niftySmallcap250NAV,
          niftyMicrocap250NAV,
          investedCapital,
          totalEquity,
          dailyPnL,
          dailyReturn,
          drawdown,
          xirr,
          cagr,
        })
      ),
    [data?.chartData]
  );

  const drawdownData = useMemo(
    () => chartData.map((d) => ({ date: String(d.date), drawdown: d.drawdown ?? 0 })),
    [chartData]
  );

  if (isLoading && !data) {
    return <DashboardLoading />;
  }

  if (!data) return <QueryFeedback label="dashboard" retry={refetch} fetching={isFetching} />;

  const {
    portfolioStats,
    dashboardStats,
    usingClose,
    sectorAllocations,
    totalCurrentValue,
    totalInvested,
    costBasis,
    totalMarketCapCr,
    totalRealizedPnL,
    totalUnrealizedPnL,
    totalCharges,
    totalTax,
    totalDividends,
    xirrValue,
    cagrValue,
    niftyCagr,
    nifty500M50Cagr,
    niftyMidcapCagr,
    niftySmallcapCagr,
    holdings,
  } = data;

  return (
    <div className="page-stack">
      <QueryFeedback label="dashboard" retry={refetch} stale fetching={isFetching} failed={isError} />
      {usingClose && <p role="status" className="text-sm text-muted-foreground">
        Live prices unavailable for some holdings. Showing last available closes.
      </p>}
      <DashboardLayout privacyMode={privacyMode}
        slots={{
          summary: (
            <MainChartCards
              totalCurrentValue={totalCurrentValue}
              totalInvested={totalInvested}
              costBasis={costBasis}
              currentNAV={dashboardStats.currentNAV}
              currentDD={dashboardStats.currentDD}
              chartData={chartData}
              privacyMode={privacyMode}
              fourthCard={
                <AvgGainLossCard
                  avgWinnerGain={portfolioStats.avgWinnerGain}
                  avgLoserLoss={portfolioStats.avgLoserLoss}
                  onClick={() => setStatsModalMetric('avgGainLoss')}
                />
              }
            />
          ),
          EquityCurve: (
            <div className="glass-card panel-body pb-2 flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Equity Curve">
                  <InViewChart forceVisible minHeight={chartHeights.EquityCurve}>
                    <EquityCurve data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          PnLSummaryCard: (
            <PnLSummaryCard
              realizedPnL={totalRealizedPnL}
              unrealizedPnL={totalUnrealizedPnL}
              totalCharges={totalCharges}
              totalTax={totalTax}
              dividends={totalDividends}
              privacyMode={privacyMode}
            />
          ),
          MetricsComboCard: (
            <MetricsComboCard
              xirrValue={xirrValue}
              cagrValue={cagrValue}
              totalCharges={totalCharges}
              totalTax={totalTax}
              totalInvested={totalInvested}
              totalDividends={totalDividends}
              niftyCagr={niftyCagr}
              nifty500M50Cagr={nifty500M50Cagr}
              niftyMidcapCagr={niftyMidcapCagr}
              niftySmallcapCagr={niftySmallcapCagr}
              privacyMode={privacyMode}
            />
          ),
          AvgHoldingCard: (
            <AvgHoldingCard
              avgHoldingPeriod={portfolioStats.avgHoldingPeriod}
              onClick={() => setStatsModalMetric('avgHolding')}
            />
          ),
          WinLossCard: (
            <WinLossCard
              winPercent={portfolioStats.winPercent}
              lossPercent={portfolioStats.lossPercent}
              onClick={() => setStatsModalMetric('winLoss')}
            />
          ),
          MarketCapCard: (
            <MarketCapCard
              largeCapPercent={portfolioStats.largeCapPercent}
              midCapPercent={portfolioStats.midCapPercent}
              smallCapPercent={portfolioStats.smallCapPercent}
              microCapPercent={portfolioStats.microCapPercent}
              nanoCapPercent={portfolioStats.nanoCapPercent}
              onHistoryClick={() => setMarketCapHistoryOpen(true)}
            />
          ),
          ReturnsCard: (
            <ReturnsCard
              weekReturn={dashboardStats.weekReturn}
              monthReturn={dashboardStats.monthReturn}
              yearReturn={dashboardStats.yearReturn}
              oneYearReturn={dashboardStats.oneYearReturn}
              privacyMode={privacyMode}
            />
          ),
          TotalMarketCapCard: (
            <TotalMarketCapCard
              totalMarketCapCr={totalMarketCapCr}
              onClick={() => setTotalMcapHistoryOpen(true)}
            />
          ),
          ProfitContributorsCard: (
            <ChartErrorBoundary componentName="Profit & Loss Contributors">
              <div style={{ minHeight: chartHeights.ProfitContributorsCard }}>
                <Suspense fallback={<DashboardPlaceholder chart="ProfitContributorsCard" privacyMode={privacyMode} />}>
                  {contributorsPromise ? (
                    <StreamedContributors
                      promise={contributorsPromise}
                      privacyMode={privacyMode}
                      onSymbolClick={(sym) => router.push(`/stock/${encodeURIComponent(sym)}`)}
                    />
                  ) : (
                    <Contributors
                      privacyMode={privacyMode}
                      onSymbolClick={(sym) => router.push(`/stock/${encodeURIComponent(sym)}`)}
                    />
                  )}
                </Suspense>
              </div>
            </ChartErrorBoundary>
          ),
          RunningAlphaChart: (
            <div className="glass-card panel-body pb-2 flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Running Alpha Chart">
                  <InViewChart minHeight={chartHeights.RunningAlphaChart}>
                    <RunningAlphaChart data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          SectorAllocationChart: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-highlight/20 to-brand-highlight/5 flex items-center justify-center shrink-0">
                    <ChartPie className="text-brand-highlight-text size-[18px]" aria-hidden />
                  </div>
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider truncate">
                    Sector Allocation
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSectorHistoryOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-glass-fill hover:bg-glass-hover border border-border-subtle text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <History className="size-3" aria-hidden="true" />
                  History
                </button>
              </div>
              <div className="flex-1">
                <ChartErrorBoundary componentName="Sector Allocation">
                  <InViewChart minHeight={chartHeights.SectorAllocationChart}>
                    <SectorAllocationChart allocations={sectorAllocations} privacyMode={privacyMode} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          DrawdownChart: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Drawdown Chart">
                  <InViewChart minHeight={chartHeights.DrawdownChart}>
                    <DrawdownChart data={drawdownData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          XirrCagrChart: (
            <div className="glass-card panel-body pb-2 flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="XIRR & CAGR Chart">
                  <InViewChart minHeight={chartHeights.XirrCagrChart}>
                    <XirrCagrChart data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          InvestedVsCurrentChart: (
            <div className="glass-card panel-body pb-2 flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Invested vs Current Chart">
                  <InViewChart minHeight={chartHeights.InvestedVsCurrentChart}>
                    <InvestedVsCurrentChart privacyMode={privacyMode} data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          DailyPnLChart: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Daily P&L Chart">
                  <InViewChart minHeight={chartHeights.DailyPnLChart}>
                    <DailyPnLChart privacyMode={privacyMode} data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          RollingReturnsChart: (
            <div className="glass-card panel-body pb-2 flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Rolling Returns Chart">
                  <InViewChart minHeight={chartHeights.RollingReturnsChart}>
                    <RollingReturnsChart data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          PerformanceHeatmap: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Performance Heatmap">
                  <InViewChart minHeight={chartHeights.PerformanceHeatmap}>
                    <PerformanceHeatmap data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          MonthlyReturnsHeatmap: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Monthly Returns Heatmap">
                  <InViewChart minHeight={chartHeights.MonthlyReturnsHeatmap}>
                    <MonthlyHistory data={chartData} />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          ExitsScatterChart: (
            <div className="glass-card panel-body pb-2 flex flex-col h-full">
              <div className="flex-1 min-h-[500px]">
                <ChartErrorBoundary componentName="Holding Period vs Returns Chart">
                  <InViewChart minHeight={chartHeights.ExitsScatterChart}>
                    <ExitDetails fallback={<DashboardPlaceholder chart="ExitsScatterChart" />}>
                      {exits => <ExitsScatterChart exits={exits} holdings={holdings} />}
                    </ExitDetails>
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          TradeReturnHistogram: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Trade Return Distribution">
                  <InViewChart minHeight={chartHeights.TradeReturnHistogram}>
                    <ExitDetails fallback={<DashboardPlaceholder chart="TradeReturnHistogram" />}>
                      {exits => <TradeReturnHistogram exits={exits} />}
                    </ExitDetails>
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
          PortfolioWaterfall: (
            <div className="glass-card panel-body flex flex-col h-full">
              <div className="flex-1">
                <ChartErrorBoundary componentName="Portfolio Compounding Waterfall">
                  <InViewChart minHeight={chartHeights.PortfolioWaterfall}>
                    <PortfolioWaterfall
                      startingCapital={chartData.length > 0 ? (chartData[0].investedCapital ?? 0) : 0}
                      netDeposits={Math.max(
                        0,
                        totalInvested - (chartData.length > 0 ? (chartData[0].investedCapital ?? 0) : 0)
                      )}
                      realizedGains={totalRealizedPnL}
                      dividends={totalDividends ?? 0}
                      unrealizedGains={totalUnrealizedPnL}
                      charges={totalCharges}
                      tax={totalTax}
                      currentEquity={totalCurrentValue}
                      privacyMode={privacyMode}
                    />
                  </InViewChart>
                </ChartErrorBoundary>
              </div>
            </div>
          ),
        }}
      />

      {statsModalMetric !== null && (
        <TradeStatsHistoryModal metric={statsModalMetric} onClose={() => setStatsModalMetric(null)}>
          <ChartErrorBoundary componentName="trade history">
            <ExitDetails fallback={<TradeStatsHistorySkeleton metric={statsModalMetric} />}>
              {exits => <TradeStatsHistoryContent metric={statsModalMetric} exits={exits} />}
            </ExitDetails>
          </ChartErrorBoundary>
        </TradeStatsHistoryModal>
      )}

      {sectorHistoryOpen && (
        <SectorHistoryModal open data={weeklySnapshots} onClose={() => setSectorHistoryOpen(false)} />
      )}

      {marketCapHistoryOpen && (
        <MarketCapHistoryModal
          open
          data={weeklySnapshots}
          onClose={() => setMarketCapHistoryOpen(false)}
        />
      )}

      {totalMcapHistoryOpen && (
        <TotalMarketCapHistoryModal
          open
          data={weeklySnapshots}
          currentTotalMarketCapCr={totalMarketCapCr}
          onClose={() => setTotalMcapHistoryOpen(false)}
        />
      )}
    </div>
  );
}
