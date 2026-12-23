'use client';

import { useHasMounted } from '@/hooks/useHasMounted';

import Loading from './loading';
import { usePortfolioExits } from '@/hooks/useQueries';
import ExitsTable from '@/components/exits/ExitsTable';
import { useLiveData } from '@/context/LiveDataContext';

export default function ExitsPage() {
  // The persisted cache can restore before this route's Suspense boundary hydrates.
  const mounted = useHasMounted();
  const { privacyMode } = useLiveData();
  const { data: exits, isPending: isLoading, isFetching } = usePortfolioExits();

  if (!mounted || isLoading) return <Loading />;
  if (!exits) return <div className="text-center py-8 text-subdued">Failed to load exits data</div>;

  return (
    <div className="animate-fade-in">
      {/* Background refresh indicator */}
      {isFetching && !isLoading && (
        <div className="fixed top-4 right-4 z-50 bg-primary/20 text-primary-light px-3 py-1 rounded-full text-xs flex items-center gap-2">
          <div className="w-2 h-2 bg-primary-text rounded-full animate-pulse"></div>
          Refreshing...
        </div>
      )}
      <ExitsTable exits={exits} privacyMode={privacyMode} />
    </div>
  );
}
