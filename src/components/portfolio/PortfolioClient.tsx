'use client';

import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';
import { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PortfolioLayout, HoldingsLoading } from './HoldingsGrid';
import HoldingsTable from './HoldingsTable';
import dynamic from 'next/dynamic';
import { useHistoricalHoldings } from '@/hooks/useQueries';
import { ActionButton } from '@/components/ui/Controls';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faScaleBalanced, faBuildingColumns } from '@fortawesome/free-solid-svg-icons';
import type { PortfolioHolding } from '@/lib/types';
import { getDematReconciliationAction } from '@/app/actions/portfolio-sync';
import { useBrokerFunds } from './rebalance/useRebalanceData';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

function HistoricalLoading() {
  return (
    <div role="status">
      <span className="sr-only">Loading historical holdings…</span>
      <HoldingsLoading historical />
    </div>
  );
}

const HistoricalHoldingsTable = dynamic(() => import('./HistoricalHoldingsTable'), {
  loading: HistoricalLoading,
});
const RebalanceModal = dynamic(() => import('./RebalanceModal'));
const DematReconciliationModal = dynamic(() => import('./DematReconciliationModal'));

interface PortfolioClientProps {
  currentHoldings: PortfolioHolding[];
  onRefreshHoldings: () => Promise<unknown>;
  privacyMode?: boolean;
}

export default function PortfolioClient({
  currentHoldings,
  onRefreshHoldings,
  privacyMode = false,
}: PortfolioClientProps) {
  const [view, setView] = useState<'current' | 'historical'>('current');
  const history = useHistoricalHoldings({ enabled: view === 'historical' });
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const rebalanceOpen = !privacyMode && searchParams.get('rebalance') === '1';
  function setRebalanceOpen(open: boolean) {
    const params = new URLSearchParams(searchParams.toString());
    if (open) {
      setView('current');
      params.set('rebalance', '1');
    } else params.delete('rebalance');
    router.replace(params.size ? pathname + '?' + params.toString() : pathname, { scroll: false });
  }
  const [reconciliationOpen, setReconciliationOpen] = useState(false);

  const reconciliation = useQuery({
    queryKey: ['broker', 'demat'],
    queryFn: () => getDematReconciliationAction(),
    refetchOnMount: 'always',
    retry: false,
    gcTime: 0,
  });
  const reconciliationData = reconciliation.data?.success && !reconciliation.isError ? reconciliation.data.data : null;
  const reconciliationError =
    reconciliation.data && !reconciliation.data.success
      ? reconciliation.data.error
      : (reconciliation.error?.message ?? null);
  const { refetch } = reconciliation;
  const fetchReconciliation = useCallback(async () => {
    await refetch();
  }, [refetch]);
  const funds = useBrokerFunds(rebalanceOpen);

  const handleSymbolClick = useCallback(
    (symbol: string) => {
      router.push(`/stock/${encodeURIComponent(symbol)}`);
    },
    [router]
  );

  const handleViewChange = (newView: 'current' | 'historical' | null) => {
    if (newView !== null) {
      setView(newView);
    }
  };

  const summary = reconciliationData?.summary;
  const totalDiscrepancies =
    (summary?.discrepancyCount ?? 0) + (summary?.missingInAlphaCount ?? 0) + (summary?.missingInDematCount ?? 0);
  const hasDiscrepancy = totalDiscrepancies > 0;

  return (
    <PortfolioLayout
      actions={
        <>
          {view === 'current' && (
            <>
              {hasDiscrepancy && (
                <ActionButton
                  className="gap-2 border border-destructive/40 bg-destructive/10 text-loss hover:bg-destructive/15"
                  onPress={() => {
                    setReconciliationOpen(true);
                    if (!reconciliationData) fetchReconciliation();
                  }}
                >
                  <FontAwesomeIcon icon={faBuildingColumns} />
                  Reconcile Demat
                  <span className="rounded-full bg-destructive px-2 text-xs font-bold text-highlight">
                    {totalDiscrepancies}
                  </span>
                </ActionButton>
              )}
              {!privacyMode && <ActionButton
                className="btn-gradient gap-2 shadow-[0_0_15px_color-mix(in_srgb,var(--accent-indigo)_30%,transparent)]"
                onPress={() => setRebalanceOpen(true)}
              >
                <FontAwesomeIcon icon={faScaleBalanced} />
                Rebalance
              </ActionButton>}
            </>
          )}
          <SegmentedControl value={view} onValueChange={handleViewChange} aria-label="portfolio view">
            <ToggleButton value="current">
              Current <span className="hidden sm:inline">&nbsp;Holdings</span>
            </ToggleButton>
            <ToggleButton value="historical">
              Historical <span className="hidden sm:inline">&nbsp;Holdings</span>
            </ToggleButton>
          </SegmentedControl>
        </>
      }
      table={
        view === 'current' ? (
          <HoldingsTable holdings={currentHoldings} privacyMode={privacyMode} onSymbolClick={handleSymbolClick} />
        ) : history.isPending ? (
          <HistoricalLoading />
        ) : !history.data ? (
          <button onClick={() => history.refetch()}>Retry loading historical holdings</button>
        ) : (
          <HistoricalHoldingsTable
            holdings={history.data}
            privacyMode={privacyMode}
            onSymbolClick={handleSymbolClick}
          />
        )
      }
    >
      {/* Demat Reconciliation Modal */}
      {reconciliationOpen && (
        <DematReconciliationModal
          open={reconciliationOpen}
          onClose={() => setReconciliationOpen(false)}
          data={reconciliationData}
          isLoading={reconciliation.isFetching}
          error={reconciliationError}
          onRefresh={fetchReconciliation}
          privacyMode={privacyMode}
        />
      )}

      {/* Rebalance Modal */}
      {rebalanceOpen && (
        <RebalanceModal
          onClose={() => setRebalanceOpen(false)}
          currentHoldings={currentHoldings}
          funds={funds}
          reconciliation={reconciliationData}
          onRefreshHoldings={onRefreshHoldings}
          onReconcile={fetchReconciliation}
        />
      )}
    </PortfolioLayout>
  );
}
