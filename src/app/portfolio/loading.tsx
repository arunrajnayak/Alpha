'use client';

import { Bar } from '@/components/ui/PageSkeleton';
import { HoldingsPending } from '@/components/portfolio/HoldingsTable';
import { useLiveData } from '@/context/LiveDataContext';

export default function Loading() {
  const { privacyMode } = useLiveData();
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <div className="page-toolbar">
        <h1 className="page-title">
          <span className="gradient-text">Portfolio</span>
        </h1>
        <div className="portfolio-actions flex max-md:gap-1.5 max-md:[&>.button]:flex-auto max-md:[&>.button]:px-2 flex-wrap items-center gap-2">
          {!privacyMode && <Bar className="h-[var(--control-height)] w-32 max-md:grow animate-pulse" />}
          <div
            aria-hidden="true"
            className="inline-flex h-[var(--control-height)] w-full md:w-fit max-w-full overflow-hidden rounded-[var(--radius-control)] border border-border bg-glass-fill p-0"
          >
            <span
              className="inline-flex h-full flex-1 md:flex-none items-center justify-center rounded-[calc(var(--radius-control)-1px)] px-3 text-sm font-semibold whitespace-nowrap text-ring"
              style={{ background: 'var(--selection-fill)', boxShadow: 'inset 0 1px 0 var(--glass-edge)' }}
            >
              Current<span className="hidden sm:inline">&nbsp;Holdings</span>
            </span>
            <span className="inline-flex h-full flex-1 md:flex-none items-center justify-center rounded-[calc(var(--radius-control)-1px)] px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground">
              Historical<span className="hidden sm:inline">&nbsp;Holdings</span>
            </span>
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="animate-pulse">
        <HoldingsPending />
      </div>
    </div>
  );
}
