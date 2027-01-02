import type { ReactNode } from 'react';
import { StockMetrics } from './StockMetrics';
import { Bar, ChartPanel, MetricPlaceholder, TitleBar } from '@/components/ui/PageSkeleton';
import { RevealCard, RevealGroup } from '@/components/ui/MotionPrimitives';
import { ChartPlaceholder, ProfilePlaceholder } from './StockPlaceholders';

export const TIMEFRAMES = ['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y', 'ALL'] as const;
export const rangeHeight = 'h-[220px] sm:h-[340px]';
// The chart and its fallback both use one scrolling row of timeframes on phones.
export const rangePanel = 'glass-card panel-body flex flex-col gap-1.5 md:gap-3';
export const phoneControls = 'max-md:gap-1 max-md:py-[calc(var(--panel-padding)/2)]';
export const rangeControls =
  'stock-range scroll-fade-x scroll-fade-[12px] flex gap-1 items-center overflow-x-auto';

export function StockLayout({
  slots,
  children,
}: {
  slots?: Record<'header' | 'chart' | 'analytics', ReactNode>;
  children?: ReactNode;
}) {
  return (
    <div className="page-stack stock-details">
      {slots?.header ?? (
        <div className="flex flex-col gap-0.5 sm:gap-1">
          <div className="max-sm:min-h-8 max-md:pointer-coarse:min-h-11"><TitleBar /></div>
          <Bar className="h-4 w-60 sm:h-5 sm:pointer-coarse:h-11" />
          <Bar className="h-4 w-32 sm:hidden" />
        </div>
      )}
      <RevealCard immediate>
        {slots?.chart ?? (
          <div className={`${rangePanel} max-md:pb-0`}>
            <Bar className="h-7 w-56 max-md:min-h-[var(--compact-height)]" />
            <div className={rangeHeight}>
              <ChartPlaceholder />
            </div>
            <div className={`${phoneControls} @container flex flex-col border-t border-transparent md:pt-1 md:gap-2 lg:flex-row lg:justify-between`}>
              <div className={rangeControls}>
                {TIMEFRAMES.map((tf) => (
                  <Bar key={tf} className="h-[var(--compact-height)] w-10 max-md:shrink-0" />
                ))}
              </div>
              <Bar className="h-[var(--compact-height)] w-full lg:w-52" />
            </div>
          </div>
        )}
      </RevealCard>
      {slots?.analytics ?? <AnalyticsLayout />}
      {children}
    </div>
  );
}

type Analytics = Record<
  'profile' | 'stats' | 'momentum' | 'rank' | 'peers' | 'fundamentals' | 'news' | 'events' | 'position',
  ReactNode
>;

export function AnalyticsLayout({ slots }: { slots?: Analytics }) {
  return (
    <>
      <RevealGroup immediate delay={0.18} className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 items-stretch">
        <RevealCard grouped className="h-full">
          {slots?.profile ?? (
            <div className="glass-card panel-body">
              <ProfilePlaceholder />
            </div>
          )}
        </RevealCard>
        <RevealCard grouped className="h-full max-sm:order-first">
          {slots?.stats ?? <StockMetrics />}
        </RevealCard>
      </RevealGroup>
      <RevealGroup immediate delay={0.34} className={`grid grid-cols-1 ${!slots || slots.rank ? 'lg:grid-cols-2' : ''} gap-2 sm:gap-4 items-stretch`}>
        <RevealCard grouped className="h-full">
          {slots?.momentum ?? <MetricPlaceholder />}
        </RevealCard>
        {(!slots || slots.rank) && (
          <RevealCard grouped className="h-full">
            {slots ? slots.rank : <ChartPanel className="h-56" />}
          </RevealCard>
        )}
      </RevealGroup>
      <RevealCard>{slots?.peers ?? <ChartPanel className="h-72" />}</RevealCard>
      <RevealCard>{slots?.fundamentals ?? <ChartPanel className="h-64" />}</RevealCard>
      {slots?.news && <RevealCard>{slots.news}</RevealCard>}
      <RevealGroup className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 items-start">
        <RevealCard grouped>{slots?.events ?? <MetricPlaceholder />}</RevealCard>
        <RevealCard grouped>{slots?.position ?? <MetricPlaceholder />}</RevealCard>
      </RevealGroup>
    </>
  );
}
