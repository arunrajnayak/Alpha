'use client';

import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { ChartPanel, MetricPlaceholder } from '@/components/ui/PageSkeleton';
import { APP_CONFIG } from '@/lib/client-config';
import { revealViewport, timings } from '@/lib/ui-motion';
import { SummaryGrid } from '@/components/portfolio/SummaryGrid';

export const chartHeights = {
  EquityCurve: 400,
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
  | 'greeting'
  | 'summary'
  | 'PnLSummaryCard'
  | 'MetricsComboCard'
  | 'AvgHoldingCard'
  | 'WinLossCard'
  | 'MarketCapCard'
  | 'ReturnsCard'
  | 'TotalMarketCapCard';

export function DashboardPlaceholder({ chart, framed = false }: { chart: Chart; framed?: boolean }) {
  return (
    <div className={framed || chart === 'ProfitContributorsCard' ? 'glass-card panel-body' : ''}>
      <div style={{ height: chartHeights[chart] }}>
        <ChartPanel framed={false} className="h-full animate-pulse" />
      </div>
    </div>
  );
}

function Section({
  immediate,
  className = 'w-full h-auto flex-none',
  children,
}: {
  immediate?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      initial={immediate ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={revealViewport}
      transition={{ duration: timings.reveal, ease: 'easeOut' }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function DashboardLayout({ slots, privacyMode = false }: { privacyMode?: boolean; slots?: Record<Slot, ReactNode> }) {
  return (
    <>
      <Section immediate className="flex min-h-8 items-center gap-3">
        {slots?.greeting ?? (
          <h1 className="page-title">
            <span className="gradient-text">Hello, {APP_CONFIG.USER_NAME}</span>
          </h1>
        )}
      </Section>
      <Section immediate className="flex-none h-auto lg:h-[192px]">
        {slots?.summary ?? (
          <SummaryGrid privacyMode={privacyMode}>
            {(privacyMode ? [1, 2, 3] : [0, 1, 2, 3]).map((i) => (
              <MetricPlaceholder key={i} className="h-full animate-pulse" />
            ))}
          </SummaryGrid>
        )}
      </Section>
      <Section immediate>{slots?.EquityCurve ?? <DashboardPlaceholder chart="EquityCurve" framed />}</Section>
      <Section immediate className={`panel-grid grid-cols-2 ${privacyMode ? 'lg:grid-cols-3' : 'lg:grid-cols-5'} lg:grid-rows-2 flex-none h-auto lg:min-h-[322px]`}>
        {!privacyMode && <div className="col-span-2 lg:row-span-2 h-full min-h-[234px] lg:min-h-0">
          {slots?.PnLSummaryCard ?? <MetricPlaceholder className="h-full" />}
        </div>}
        <div className="col-span-2 lg:row-span-2 h-full min-h-[322px] lg:min-h-0">
          {slots?.MetricsComboCard ?? <MetricPlaceholder className="h-full" />}
        </div>
        <div className="lg:col-span-1 lg:row-span-1 h-full min-h-[120px] lg:min-h-0">
          {slots?.AvgHoldingCard ?? <MetricPlaceholder className="h-full" />}
        </div>
        <div className="lg:col-span-1 lg:row-span-1 h-full min-h-[120px] lg:min-h-0">
          {slots?.WinLossCard ?? <MetricPlaceholder className="h-full" />}
        </div>
      </Section>
      <Section immediate className="panel-grid grid-cols-1 lg:grid-cols-8 flex-none h-auto lg:min-h-[168px]">
        <div className="col-span-1 lg:col-span-3 min-h-[224px] md:min-h-[144px] lg:min-h-0 h-full">
          {slots?.MarketCapCard ?? <MetricPlaceholder className="h-full" />}
        </div>
        <div className="col-span-1 lg:col-span-3 min-h-[190px] md:min-h-[144px] lg:min-h-0 h-full">
          {slots?.ReturnsCard ?? <MetricPlaceholder className="h-full" />}
        </div>
        <div className="col-span-1 lg:col-span-2 min-h-[120px] h-full">
          {slots?.TotalMarketCapCard ?? <MetricPlaceholder className="h-full" />}
        </div>
      </Section>
      <Section immediate>
        {slots?.ProfitContributorsCard ?? <DashboardPlaceholder chart="ProfitContributorsCard" framed />}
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
    </>
  );
}
