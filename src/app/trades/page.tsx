'use client';

import { useHasMounted } from '@/hooks/useHasMounted';

import Loading from './loading';

import { useSymbolMappings } from '@/hooks/useQueries';
import ManageTradesClient from './ManageTradesClient';

export default function TradesPage() {
  // The persisted cache can restore before this route's Suspense boundary hydrates.
  const mounted = useHasMounted();
  const { data: mappings, isPending: mappingsLoading, isFetching } = useSymbolMappings();

  const isLoading = mappingsLoading;

  if (!mounted || isLoading) {
    return <Loading />;
  }

  return (
    <section className="trades-page animate-fade-in">
      {/* Background refresh indicator */}
      {isFetching && !isLoading && (
        <div className="fixed top-4 right-4 z-50 bg-primary/20 text-primary-light px-3 py-1 rounded-full text-xs flex items-center gap-2">
          <div className="w-2 h-2 bg-primary-text rounded-full animate-pulse"></div>
          Refreshing...
        </div>
      )}
      <ManageTradesClient
        initialMappings={mappings || {}}
      />
    </section>
  );
}
