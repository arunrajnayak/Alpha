'use client';

import { useHasMounted } from '@/hooks/useHasMounted';

import type { PortfolioHolding } from '@/lib/types';
import { Suspense } from 'react';
import { usePortfolioHoldings } from '@/hooks/useQueries';
import PortfolioClient from '@/components/portfolio/PortfolioClient';
import { useLiveData } from '@/context/LiveDataContext';
import PortfolioLoading from './loading';

type Props = { initial: Promise<PortfolioHolding[] | null> };

function PortfolioContent({ initial }: Props) {
  // The persisted cache can restore before this route's Suspense boundary hydrates.
  const mounted = useHasMounted();
  const { privacyMode } = useLiveData();
  const { data: currentHoldings, isPending, isFetching, dataUpdatedAt, refetch, isError } = usePortfolioHoldings(initial);

  if (!mounted || isPending) {
    return <PortfolioLoading />;
  }

  if (!currentHoldings) {
    return <div className="text-center py-8 text-gray-400">Failed to load portfolio data. <button onClick={() => refetch()}>Retry</button></div>;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Background refresh indicator */}
      {isFetching && (
        <div className="fixed top-4 right-4 z-50 bg-blue-500/20 text-blue-300 px-3 py-1 rounded-full text-xs flex items-center gap-2">
          <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse"></div>
          Refreshing...
        </div>
      )}
      <div className="text-xs text-slate-400" title="Fetch time, not exchange quote time">
        Holdings loaded {new Date(dataUpdatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
        {isError && <button className="ml-2 underline" onClick={() => refetch()}>Refresh failed. Retry</button>}
      </div>
      <PortfolioClient
        currentHoldings={currentHoldings}
        privacyMode={privacyMode}
      />
    </div>
  );
}

export default function PortfolioPage({ initial }: Props) {
  return (
    <Suspense fallback={<PortfolioLoading />}>
      <PortfolioContent initial={initial} />
    </Suspense>
  );
}
