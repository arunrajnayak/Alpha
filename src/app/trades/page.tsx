'use client';

import { useHasMounted } from '@/hooks/useHasMounted';

import Loading from './loading';

import { useTransactions, useSymbolMappings } from '@/hooks/useQueries';
import ManageTradesClient from './ManageTradesClient';

export default function TradesPage() {
  // The persisted cache can restore before this route's Suspense boundary hydrates.
  const mounted = useHasMounted();
  const { data: transactions, isPending: transactionsLoading } = useTransactions();
  const { data: mappings, isPending: mappingsLoading, isFetching } = useSymbolMappings();

  const isLoading = transactionsLoading || mappingsLoading;

  if (!mounted || isLoading) {
    return <Loading />;
  }

  if (!transactions) {
    return <div className="text-center py-8 text-gray-400">Failed to load transactions</div>;
  }

  return (
    <div className="animate-fade-in">
      {/* Background refresh indicator */}
      {isFetching && !isLoading && (
        <div className="fixed top-4 right-4 z-50 bg-blue-500/20 text-blue-300 px-3 py-1 rounded-full text-xs flex items-center gap-2">
          <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse"></div>
          Refreshing...
        </div>
      )}
      <div className="flex-1 min-h-0">
        <ManageTradesClient
          initialTransactions={transactions}
          initialMappings={mappings || {}}
        />
      </div>
    </div>
  );
}
