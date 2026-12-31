'use client';

import { timings } from '@/lib/ui-motion';
import type { ReactNode, Ref } from 'react';
import { motion } from 'motion/react';
import { SIDEBAR_INDICES } from '@/components/market/IndexSidebar';
import MarketMoodSkeleton from '@/components/market/MarketMoodSkeleton';
import { Bar, ChartPanel, TitleBar } from '@/components/ui/PageSkeleton';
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

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: timings.stagger } },
};

export const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: timings.reveal, ease: 'easeOut' as const } },
};

type MarketSlots = Record<
  | 'header'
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
    <motion.div className="page-stack" variants={containerVariants} initial={false} animate="visible">
      {!embedded && (
        <>
          {slots?.header ?? (
            <div className="page-toolbar">
              <TitleBar />
              <Bar className="size-9 pointer-coarse:size-11" />
            </div>
          )}
          <nav
            aria-label="Market sections"
            className="market-links grid grid-cols-3 gap-1 text-[11px] font-medium text-subtle sm:flex sm:flex-wrap sm:gap-2 sm:text-xs"
          >
            {[
              ['mood', 'MMI'],
              ['movers', 'Movers'],
              ['indices', 'Indices & sectors'],
              ['ath', 'ATH distance'],
              ['health', 'Health trends'],
              ['activity', 'FII / DII'],
            ].map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className="flex items-center justify-center text-center rounded-lg border border-border bg-card-alt/50 px-1 py-1 sm:px-3 sm:py-2 hover:bg-muted hover:text-foreground focus-visible:outline-gain"
              >
                {label}
              </a>
            ))}
          </nav>
        </>
      )}
      {slots?.error}
      {!embedded && (
        <>
          <motion.div variants={itemVariants} className="flex flex-col gap-2 sm:gap-4 md:gap-5">
            {slots?.mood ?? <MarketMoodSkeleton />}
            {slots?.breadth ?? <MarketChartFrame chart="breadth" />}
            <div id="movers" className="scroll-mt-4">
              {slots?.movers ?? <TopMovers loading />}
            </div>
            {slots?.dynamics ?? <IntradayDynamicsMovers loading />}
            {slots?.distribution ?? <MarketChartFrame chart="distribution" />}
          </motion.div>
          <motion.div variants={itemVariants} id="indices" className="pt-2 scroll-mt-4">
            <div className="flex items-center gap-3 mb-1">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-highlight/10 to-transparent" />
              <h2 className="text-xs md:text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                Index Constituents & Heatmap
              </h2>
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-highlight/10 to-transparent" />
            </div>
          </motion.div>
        </>
      )}
      <motion.div ref={heatmapRef} variants={itemVariants} className="flex flex-col md:flex-row gap-2 md:gap-5">
        {slots?.sidebar ?? (
          <div className="grid grid-cols-3 gap-2 md:content-start md:w-[220px] md:grid-cols-1">
            {SIDEBAR_INDICES.map((name) => (
              <Bar key={name} className="h-[72px] md:h-[88px]" />
            ))}
          </div>
        )}
        {slots?.content ?? <IndexPlaceholder />}
      </motion.div>
      {slots ? slots.sectors : <IndexPlaceholder sector />}
      {!embedded && (
        <motion.div id="ath" className="scroll-mt-4" variants={itemVariants}>
          {slots?.ath ?? <MarketChartFrame chart="ath" />}
        </motion.div>
      )}
      {slots ? (
        slots.children
      ) : (
        <>
          <HealthPlaceholder />
          <ChartPanel className="h-96" />
        </>
      )}
    </motion.div>
  );
}
