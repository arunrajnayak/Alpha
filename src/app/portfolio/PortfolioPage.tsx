'use client';

import { QueryFeedback } from '@/components/ui/QueryFeedback';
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
  const { data: currentHoldings, isPending, isFetching, refetch, isError } = usePortfolioHoldings(initial);

  if (!mounted || isPending) {
    return <PortfolioLoading />;
  }

  if (!currentHoldings) return <QueryFeedback label="holdings" retry={refetch} fetching={isFetching} />;

  return (
    <div className="page-stack">
      <QueryFeedback label="holdings" retry={refetch} stale fetching={isFetching} failed={isError} />
      <PortfolioClient
        currentHoldings={currentHoldings}
        onRefreshHoldings={refetch}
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
