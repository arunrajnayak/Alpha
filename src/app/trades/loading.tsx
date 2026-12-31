'use client';

import { Bar } from '@/components/ui/PageSkeleton';
import { useLiveData } from '@/context/LiveDataContext';
import { TradesPending } from './TradeHeader';

export default function Loading() {
  const { privacyMode } = useLiveData();
  return (
    <div className="page-stack trades-page">
      <span role="status" className="sr-only">Loading page…</span>
      <div className="page-toolbar shrink-0 max-sm:flex-col max-sm:items-stretch!">
        <h1 className="page-title shrink-0">
          <span className="gradient-text">Trades</span>
        </h1>
        <div aria-hidden="true" className="animate-pulse flex min-w-0 flex-1 items-center max-sm:flex-wrap max-sm:justify-between sm:justify-end gap-1 md:gap-2.5">
          <Bar className="h-[var(--control-height)] basis-full sm:basis-[300px]" />
          <Bar className="h-[var(--control-height)] w-24 shrink-0 md:w-60" />
          {!privacyMode && [0, 1, 2].map(i => <Bar key={i} className="size-9 shrink-0 pointer-coarse:size-11" />)}
        </div>
      </div>
      <div aria-hidden="true" className="animate-pulse">
        <TradesPending />
      </div>
    </div>
  );
}
