'use client';

import { QueryFeedback } from '@/components/ui/QueryFeedback';
import { useHasMounted } from '@/hooks/useHasMounted';

import Loading from './loading';
import { usePortfolioExits } from '@/hooks/useQueries';
import ExitsTable from '@/components/exits/ExitsTable';
import { useLiveData } from '@/context/LiveDataContext';

export default function ExitsPage() {
  // The persisted cache can restore before this route's Suspense boundary hydrates.
  const mounted = useHasMounted();
  const { privacyMode } = useLiveData();
  const { data: exits, isPending: isLoading, isFetching, isError, refetch } = usePortfolioExits();

  if (!mounted || isLoading) return <Loading />;
  if (!exits) return <QueryFeedback label="exits" retry={refetch} fetching={isFetching} />;

  return (
    <div className="animate-fade-in">
      <QueryFeedback label="exits" retry={refetch} stale fetching={isFetching} failed={isError} />
      <ExitsTable exits={exits} privacyMode={privacyMode} />
    </div>
  );
}
