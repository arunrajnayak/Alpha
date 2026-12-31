'use client';

import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import { DirectionalView } from '@/components/ui/MotionPrimitives';
import { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HistoricalPending } from '@/components/portfolio/HistoricalHoldingsTable';
import HoldingsTable from './HoldingsTable';
import dynamic from 'next/dynamic';
import { useHistoricalHoldings } from '@/hooks/useQueries';
import { Button } from '@heroui/react';
import { Landmark, Scale } from 'lucide-react';
import type { PortfolioHolding } from '@/lib/types';
import { getDematReconciliationAction } from '@/app/actions/portfolio-sync';
import { useBrokerFunds } from './rebalance/useRebalanceData';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

function HistoricalLoading() {
    return (
        <div role="status">
            <span className="sr-only">Loading historical holdings…</span>
            <HistoricalPending />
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
    privacyMode = false
}: PortfolioClientProps) {
    const [view, setView] = useState<'current' | 'historical'>('current');
    const history = useHistoricalHoldings({ enabled: view === 'historical' });
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();
    const rebalanceOpen = searchParams.get('rebalance') === '1';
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
        refetchOnMount: 'always', retry: false, gcTime: 0,
    });
    const reconciliationData = reconciliation.data?.success && !reconciliation.isError ? reconciliation.data.data : null;
    const reconciliationError = reconciliation.data && !reconciliation.data.success
        ? reconciliation.data.error : reconciliation.error?.message ?? null;
    const { refetch } = reconciliation;
    const fetchReconciliation = useCallback(async () => { await refetch(); }, [refetch]);
    const funds = useBrokerFunds(rebalanceOpen);
    const brokerCash = funds.data?.success && !funds.isError ? funds.data.data : null;

    const handleSymbolClick = useCallback((symbol: string) => {
        router.push(`/stock/${encodeURIComponent(symbol)}`);
    }, [router]);

    const handleViewChange = (
        event: React.MouseEvent<HTMLElement>,
        newView: 'current' | 'historical' | null,
    ) => {
        if (newView !== null) {
            setView(newView);
        }
    };

    const summary = reconciliationData?.summary;
    const totalDiscrepancies = (summary?.discrepancyCount ?? 0) + (summary?.missingInAlphaCount ?? 0) + (summary?.missingInDematCount ?? 0);
    const hasDiscrepancy = totalDiscrepancies > 0;

    return (
        <div className="page-stack">

            <div className="page-toolbar">
                <h1 className="page-title">
                    <span className="gradient-text">Portfolio</span>
                </h1>
                
                <div className="portfolio-actions flex gap-2 items-center flex-wrap">
                    {view === 'current' && (
                        <>
                            {/* Reconcile Demat Button - only visible when discrepancies exist */}
                            {hasDiscrepancy && (
                                <Button
                                    variant="outline"
                                    onPress={() => {
                                        setReconciliationOpen(true);
                                        if (!reconciliationData) fetchReconciliation();
                                    }}
                                    className="border-destructive/40 text-loss bg-destructive/10 hover:bg-destructive/15 hover:border-destructive/60"
                                >
                                    <Landmark className="size-4" aria-hidden />
                                    Reconcile Demat
                                    <span className="ml-1 px-1.5 py-0.5 rounded-full bg-destructive text-highlight text-[0.65rem] font-bold leading-none">
                                        {totalDiscrepancies}
                                    </span>
                                </Button>
                            )}

                            {/* Rebalance Button - hidden in privacy mode */}
                            {!privacyMode && (
                                <Button
                                    variant="primary"
                                    className="btn-gradient shadow-[0_0_15px_color-mix(in_srgb,var(--accent-indigo)_30%,transparent)]"
                                    onPress={() => setRebalanceOpen(true)}
                                >
                                    <Scale className="size-4" aria-hidden />
                                    Rebalance
                                </Button>
                            )}
                        </>
                    )}

                    <SegmentedControl
                        value={view}
                        exclusive
                        onChange={handleViewChange}
                        aria-label="portfolio view"
                    >
                        <SegmentedOption value="current">
                            Current <span className="hidden sm:inline">&nbsp;Holdings</span>
                        </SegmentedOption>
                        <SegmentedOption value="historical">
                            Historical <span className="hidden sm:inline">&nbsp;Holdings</span>
                        </SegmentedOption>
                    </SegmentedControl>
                </div>
            </div>

            <DirectionalView viewKey={view} direction={view === 'historical' ? 1 : -1}>
                <section>
                    {view === 'current' ? (
                         <HoldingsTable holdings={currentHoldings} privacyMode={privacyMode} onSymbolClick={handleSymbolClick} />
                    ) : history.isPending ? (
                        <HistoricalLoading />
                    ) : !history.data ? (
                        <Button variant="secondary" onPress={() => history.refetch()}>Retry loading historical holdings</Button>
                    ) : (
                        <HistoricalHoldingsTable holdings={history.data} privacyMode={privacyMode} onSymbolClick={handleSymbolClick} />
                    )}
                </section>
            </DirectionalView>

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
            {rebalanceOpen && !privacyMode && (
                <RebalanceModal
                    onClose={() => setRebalanceOpen(false)}
                    currentHoldings={currentHoldings}
                    funds={funds}
                    reconciliation={reconciliationData}
                    onRefreshHoldings={onRefreshHoldings}
                    onReconcile={fetchReconciliation}
                />
            )}

        </div>
    );
}
