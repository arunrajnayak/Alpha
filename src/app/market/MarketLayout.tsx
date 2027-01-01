'use client';

import { createRevealGroupVariants, createRevealItemVariants } from '@/lib/ui-motion';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import type { ReactNode, Ref } from 'react';
import { SIDEBAR_INDICES } from '@/components/market/IndexSidebar';
import MarketMoodSkeleton from '@/components/market/MarketMoodSkeleton';
import { Bar, ChartPanel } from '@/components/ui/PageSkeleton';
import TopMovers from '@/components/market/TopMovers';
import IntradayDynamicsMovers from '@/components/market/IntradayDynamicsMovers';
import { MarketChartFrame } from '@/components/market/MarketChartFrame';

export function IndexPlaceholder({ sector = false }: { sector?: boolean }) {
  return (
    <div className="glass-card panel-body flex min-w-0 flex-col gap-3 md:flex-1">
      <div className="flex justify-between gap-3">
        <Bar className="h-10 w-32" />
        <Bar className="h-10 w-1/3" />
      </div>
      <div
        className={`grid-cols-4 grid-rows-3 gap-1 ${sector ? 'grid h-[260px] md:h-[400px]' : 'hidden md:grid md:h-[500px]'}`}
      >
        <Bar className="col-span-2 row-span-2" />
        {Array.from({ length: 8 }, (_, i) => (
          <Bar key={i} />
        ))}
      </div>
    </div>
  );
}

export function HealthPlaceholder() {
  return (
    <div className="page-stack" aria-hidden="true">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Bar key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <ChartPanel className="h-[340px] sm:h-[420px] md:h-[540px]" />
    </div>
  );
}

export const itemVariants = createRevealItemVariants(false);
const containerVariants = createRevealGroupVariants(false);
void containerVariants;

type MarketSlots = Record<
  | 'status'
  | 'updated'
  | 'refresh'
  | 'error'
  | 'mood'
  | 'breadth'
  | 'movers'
  | 'dynamics'
  | 'distribution'
  | 'sidebar'
  | 'content'
  | 'sectors'
  | 'ath'
  | 'children',
  ReactNode
>;

export function MarketLayout({
  slots,
  embedded,
  heatmapRef,
}: {
  slots?: MarketSlots;
  embedded?: boolean;
  heatmapRef?: Ref<HTMLDivElement>;
}) {
  return (
    <div className="page-stack">
      {!embedded && (
        <div className="page-toolbar flex-nowrap!">
          <div className="@container min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <h1 className="page-title">
                <span className="gradient-text">Markets health</span>
              </h1>
              {slots?.status}
            </div>
            <div className="mt-0.5 flex h-4 items-center text-[11px] leading-4 text-dim">
              {slots?.updated ?? <Bar className="h-3 w-36" />}
            </div>
          </div>
          {slots?.refresh ?? <Bar className="size-9 shrink-0 pointer-coarse:size-11" />}
        </div>
      )}
      {slots?.error}
      {!embedded && (
        <>
          <div className="flex flex-col gap-2 sm:gap-4 md:gap-5">
            <RevealCard immediate index={0}>{slots?.mood ?? <MarketMoodSkeleton />}</RevealCard>
            <RevealCard immediate index={1} delay={0.08}>{slots?.breadth ?? <MarketChartFrame chart="breadth" />}</RevealCard>
            <RevealCard id="movers" className="scroll-mt-4">
              {slots?.movers ?? <TopMovers loading />}
            </RevealCard>
            <RevealCard>{slots?.dynamics ?? <IntradayDynamicsMovers loading />}</RevealCard>
            <RevealCard>{slots?.distribution ?? <MarketChartFrame chart="distribution" />}</RevealCard>
          </div>
          <RevealCard id="indices" className="pt-2 scroll-mt-4">
            <div className="flex items-center gap-3 mb-1">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-highlight/10 to-transparent" />
              <h2 className="text-xs md:text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Index Constituents & Heatmap
              </h2>
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-highlight/10 to-transparent" />
            </div>
          </RevealCard>
        </>
      )}
      <RevealCard ref={heatmapRef} className="flex flex-col md:flex-row gap-2 md:gap-5">
        {slots?.sidebar ?? (
          <div className="grid grid-cols-2 gap-2 md:content-start md:w-[220px] md:grid-cols-1">
            {SIDEBAR_INDICES.map((name) => (
              <Bar key={name} className="h-[72px] md:h-[88px]" />
            ))}
          </div>
        )}
        {slots?.content ?? <IndexPlaceholder />}
      </RevealCard>
      {slots ? slots.sectors : <RevealCard><IndexPlaceholder sector /></RevealCard>}
      {!embedded && (
        <RevealCard id="ath" className="scroll-mt-4">
          {slots?.ath ?? <MarketChartFrame chart="ath" />}
        </RevealCard>
      )}
      {slots ? (
        slots.children
      ) : (
        <>
          <HealthPlaceholder />
          <ChartPanel className="h-96" />
        </>
      )}
    </div>
  );
}
