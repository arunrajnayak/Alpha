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
        <div className="portfolio-actions flex flex-wrap items-center gap-2">
          {!privacyMode && <Bar className="h-[var(--control-height)] w-32 animate-pulse" />}
          <div
            aria-hidden="true"
            className="inline-flex h-[var(--control-height)] items-center w-full md:w-fit max-w-full overflow-hidden rounded-lg border border-border bg-muted/60 p-0.5"
          >
            <span className="rounded-md bg-primary/20 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-foreground">
              Current<span className="hidden sm:inline">&nbsp;Holdings</span>
            </span>
            <span className="rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap text-muted-foreground">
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
