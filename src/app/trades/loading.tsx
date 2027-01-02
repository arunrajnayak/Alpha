'use client';

import { Bar } from '@/components/ui/PageSkeleton';
import { useLiveData } from '@/context/LiveDataContext';
import { tradeToolbar, tradeTools, TradesPending } from './TradeHeader';

export default function Loading() {
  const { privacyMode } = useLiveData();
  return (
    <div className="page-stack trades-page">
      <span role="status" className="sr-only">Loading page…</span>
      <div className={tradeToolbar}>
        <h1 className="page-title shrink-0">
          <span className="gradient-text">Trades</span>
        </h1>
        <div aria-hidden="true" className={`animate-pulse ${tradeTools}`}>
          <Bar className="h-[var(--control-height)] basis-full sm:basis-[300px]" />
          <Bar className="h-[var(--control-height)] w-24 shrink-0 md:w-60" />
          {!privacyMode && [0, 1, 2].map(i => <Bar key={i} className="size-9 shrink-0 pointer-coarse:size-11" />)}
        </div>
      </div>
      <div aria-hidden="true" className="animate-pulse max-md:flex max-md:flex-col max-md:flex-1 max-md:min-h-0">
        <TradesPending />
      </div>
    </div>
  );
}
