'use client';

import type { ReactNode } from 'react';
import { Bar } from '@/components/ui/PageSkeleton';
import { RevealCard } from '@/components/ui/MotionPrimitives';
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
    <div className="page-stack screener-page" aria-busy={!table}>
      <div className="page-toolbar compact-controls [--title-gap:0.5rem]">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="page-title">
            <span className="gradient-text">Momentum Screener</span>
          </h1>
          <div className="flex h-4 items-center">{header ?? <Bar className="h-3 w-36" />}</div>
        </div>
        {tools ?? <Bar className="h-9 w-[124px] pointer-coarse:h-11 pointer-coarse:w-[148px]" />}
      </div>
      {filters ?? (
        <div className="flex flex-col justify-between gap-1 md:gap-2 md:min-h-12 md:flex-row md:items-center">
          <Bar className="h-[var(--compact-height)] w-full md:w-64" />
          <Bar className="h-[38px] w-full max-md:pointer-coarse:h-[50px] md:h-12 md:w-96" />
        </div>
      )}
      <RevealCard
        immediate
        className="@container min-h-0 overflow-auto scroll-fade-b scroll-fade-[20px] overscroll-contain rounded-lg border border-muted/60"
        onTouchStart={(event) => {
          if (event.currentTarget.scrollTop > 0) event.stopPropagation();
        }}
      >
        {table ?? <RankingsTable busy />}
      </RevealCard>
      {children}
    </div>
  );
}
