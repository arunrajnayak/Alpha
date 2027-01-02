'use client';

import type { ReactNode } from 'react';
import { ChartPanel, MetricPlaceholder } from '@/components/ui/PageSkeleton';
import { CardReveals, ViewportCard } from '@/components/ui/CardReveals';
import { ContributorsPlaceholder } from '@/components/portfolio/ContributorsFrame';
import { PhoneEquitySkeleton, equityMinHeight } from '@/components/portfolio/EquityFrame';
import { SummaryGrid } from '@/components/portfolio/SummaryGrid';

export const chartHeights = {
  EquityCurve: equityMinHeight,
  ProfitContributorsCard: 300,
  RunningAlphaChart: 400,
  SectorAllocationChart: 360,
  DrawdownChart: 400,
  XirrCagrChart: 380,
  InvestedVsCurrentChart: 400,
  DailyPnLChart: 300,
  RollingReturnsChart: 400,
  PerformanceHeatmap: 280,
  MonthlyReturnsHeatmap: 280,
  ExitsScatterChart: 500,
  TradeReturnHistogram: 360,
  PortfolioWaterfall: 380,
} as const;

type Chart = keyof typeof chartHeights;
type Slot =
  | Chart
  | 'summary'
  | 'PnLSummaryCard'
  | 'MetricsComboCard'
  | 'AvgHoldingCard'
  | 'WinLossCard'
  | 'MarketCapCard'
  | 'ReturnsCard'
  | 'TotalMarketCapCard';

export function DashboardPlaceholder({ chart, framed = false, privacyMode = false }: {
  chart: Chart;
  framed?: boolean;
  privacyMode?: boolean;
}) {
  const contributors = chart === 'ProfitContributorsCard';
  const panel = (
    <div className={framed || contributors ? 'glass-card panel-body' : ''}>
      {chart === 'EquityCurve' && <PhoneEquitySkeleton />}
      <div className={chart === 'EquityCurve' ? 'max-md:hidden' : undefined} style={{ height: chartHeights[chart] }}>
        <ChartPanel framed={false} className="h-full animate-pulse" />
      </div>
    </div>
  );

  if (!contributors) return panel;
  return (
    <>
      <ContributorsPlaceholder privacyMode={privacyMode} phoneOnly />
      <div className="max-md:hidden">{panel}</div>
    </>
  );
}

function Section({
  className = 'w-full h-auto flex-none',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <ViewportCard className={className}>
      {children}
    </ViewportCard>
  );
}

export function DashboardLayout({ slots, privacyMode = false }: { privacyMode?: boolean; slots?: Record<Slot, ReactNode> }) {
  return (
    <CardReveals instant={!slots}>
      <h1 className="page-title">
        <span className="gradient-text">Dashboard</span>
      </h1>
      <div className="flex-none h-auto lg:h-[192px]">
        {slots?.summary ?? (
          <SummaryGrid privacyMode={privacyMode}>
            {(privacyMode ? [1, 2, 3] : [0, 1, 2, 3]).map((i) => (
              <ViewportCard key={i} className="h-full">
                <MetricPlaceholder className="h-full animate-pulse max-md:gap-1" />
              </ViewportCard>
            ))}
          </SummaryGrid>
        )}
      </div>
      <Section>{slots?.EquityCurve ?? <DashboardPlaceholder chart="EquityCurve" framed />}</Section>
      <div
        className={`panel-grid grid-cols-2 ${privacyMode ? 'lg:grid-cols-3' : 'lg:grid-cols-5'} lg:grid-rows-2 flex-none h-auto lg:min-h-[322px]`}
      >
        {!privacyMode && (
          <ViewportCard className="col-span-2 lg:row-span-2 h-full min-h-[234px] lg:min-h-0">
            {slots?.PnLSummaryCard ?? <MetricPlaceholder className="h-full" />}
          </ViewportCard>
        )}
        <ViewportCard className="col-span-2 lg:row-span-2 h-full min-h-[322px] lg:min-h-0">
          {slots?.MetricsComboCard ?? <MetricPlaceholder className="h-full" />}
        </ViewportCard>
        <ViewportCard className="lg:col-span-1 lg:row-span-1 h-full min-h-[120px] lg:min-h-0">
          {slots?.AvgHoldingCard ?? <MetricPlaceholder className="h-full" />}
        </ViewportCard>
        <ViewportCard className="lg:col-span-1 lg:row-span-1 h-full min-h-[120px] lg:min-h-0">
          {slots?.TotalMarketCapCard ?? <MetricPlaceholder className="h-full" />}
        </ViewportCard>
      </div>
      <div
        className="panel-grid grid-cols-1 lg:grid-cols-8 flex-none h-auto lg:min-h-[168px]"
      >
        <ViewportCard className="col-span-1 lg:col-span-3 min-h-[224px] md:min-h-[144px] lg:min-h-0 h-full">
          {slots?.MarketCapCard ?? <MetricPlaceholder className="h-full" />}
        </ViewportCard>
        <ViewportCard className="col-span-1 lg:col-span-3 min-h-[190px] md:min-h-[144px] lg:min-h-0 h-full">
          {slots?.ReturnsCard ?? <MetricPlaceholder className="h-full" />}
        </ViewportCard>
        <ViewportCard className="col-span-1 lg:col-span-2 min-h-[120px] h-full">
          {slots?.WinLossCard ?? <MetricPlaceholder className="h-full" />}
        </ViewportCard>
      </div>
      <Section>
        {slots?.ProfitContributorsCard ?? <DashboardPlaceholder chart="ProfitContributorsCard" privacyMode={privacyMode} />}
      </Section>
      <Section>{slots?.RunningAlphaChart ?? <DashboardPlaceholder chart="RunningAlphaChart" framed />}</Section>
      <Section>{slots?.SectorAllocationChart ?? <DashboardPlaceholder chart="SectorAllocationChart" framed />}</Section>
      <Section>{slots?.DrawdownChart ?? <DashboardPlaceholder chart="DrawdownChart" framed />}</Section>
      <Section>{slots?.XirrCagrChart ?? <DashboardPlaceholder chart="XirrCagrChart" framed />}</Section>
      {!privacyMode && <Section>
        {slots?.InvestedVsCurrentChart ?? <DashboardPlaceholder chart="InvestedVsCurrentChart" framed />}
      </Section>}
      <Section>{slots?.DailyPnLChart ?? <DashboardPlaceholder chart="DailyPnLChart" framed />}</Section>
      <Section>{slots?.RollingReturnsChart ?? <DashboardPlaceholder chart="RollingReturnsChart" framed />}</Section>
      <Section>{slots?.PerformanceHeatmap ?? <DashboardPlaceholder chart="PerformanceHeatmap" framed />}</Section>
      <Section>{slots?.MonthlyReturnsHeatmap ?? <DashboardPlaceholder chart="MonthlyReturnsHeatmap" framed />}</Section>
      <Section>{slots?.ExitsScatterChart ?? <DashboardPlaceholder chart="ExitsScatterChart" framed />}</Section>
      <Section>{slots?.TradeReturnHistogram ?? <DashboardPlaceholder chart="TradeReturnHistogram" framed />}</Section>
      {!privacyMode && <Section>{slots?.PortfolioWaterfall ?? <DashboardPlaceholder chart="PortfolioWaterfall" framed />}</Section>}
    </CardReveals>
  );
}
