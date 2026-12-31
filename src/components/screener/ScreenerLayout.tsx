'use client';

import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { Bar } from '@/components/ui/PageSkeleton';
import { RankingsTable } from './RankingsTable';

export function ScreenerLayout({
  header,
  tools,
  filters,
  table,
  children,
}: {
  header?: ReactNode;
  tools?: ReactNode;
  filters?: ReactNode;
  table?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <motion.div className="page-stack screener-page" initial={false} animate={{ opacity: 1 }} aria-busy={!table}>
      <div className="page-toolbar compact-controls">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="page-title">
            <span className="gradient-text">Momentum Screener</span>
          </h1>
          {header}
        </div>
        {tools ?? <Bar className="h-9 w-[124px] pointer-coarse:h-11 pointer-coarse:w-[148px]" />}
      </div>
      {filters ?? (
        <div className="flex flex-wrap justify-between gap-2 md:min-h-12">
          <Bar className="h-10 w-full md:w-64" />
          <Bar className="h-10 w-full md:w-52" />
        </div>
      )}
      <div
        className="@container min-h-0 overflow-auto scroll-fade-b scroll-fade-[20px] overscroll-contain rounded-lg border border-muted/60"
        onTouchStart={(event) => {
          if (event.currentTarget.scrollTop > 0) event.stopPropagation();
        }}
      >
        {table ?? <RankingsTable busy />}
      </div>
      {children}
    </motion.div>
  );
}
