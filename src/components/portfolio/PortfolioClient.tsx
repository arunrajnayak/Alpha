'use client';

import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import TableSkeleton from '@/components/ui/TableSkeleton';
import HoldingsTable from './HoldingsTable';
import dynamic from 'next/dynamic';
import { useHistoricalHoldings } from '@/hooks/useQueries';
import ToggleButton from '@mui/material/ToggleButton';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faScaleBalanced, faBuildingColumns } from '@fortawesome/free-solid-svg-icons';
import type { PortfolioHolding } from '@/lib/types';
import { getDematReconciliationAction } from '@/app/actions/portfolio-sync';
import { useBrokerFunds } from './rebalance/useRebalanceData';
import { formatCurrency } from '@/lib/format';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

function HistoricalLoading() {
    return (
        <div role="status">
            <span className="sr-only">Loading historical holdings…</span>
            <TableSkeleton className="motion-safe:animate-pulse" />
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
                <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.75, sm: 2 }, flexWrap: 'wrap' }}>
                    <h1 className="page-title">
                        <span className="gradient-text">Portfolio</span>
                    </h1>

                    {/* Informational Available Cash Pill (Strictly informational: NEVER in NAV/XIRR) */}
                    {brokerCash && (
                        <Box sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 1,
                            bgcolor: 'color-mix(in srgb, var(--muted) 50%, transparent)',
                            border: '1px solid var(--glass-edge)',
                            borderRadius: '50px',
                            px: 2,
                            py: 0.6,
                            fontSize: '0.75rem',
                        }}>
                            <span className="text-muted-foreground">Available Cash:</span>
                            <span className="font-semibold text-gain font-mono">
                                {privacyMode ? '••••••' : formatCurrency(brokerCash.availableCash)}
                            </span>
                            <span className="text-[0.65rem] text-dim">(Zerodha)</span>
                        </Box>
                    )}
                </Box>
                
                <Box sx={{ display: 'flex', gap: { xs: 0.75, sm: 1.5 }, alignItems: 'center', flexWrap: 'wrap' }}>
                    {view === 'current' && (
                        <>
                            {/* Reconcile Demat Button - only visible when discrepancies exist */}
                            {hasDiscrepancy && (
                                <Button
                                    variant="outlined"
                                    onClick={() => {
                                        setReconciliationOpen(true);
                                        if (!reconciliationData) fetchReconciliation();
                                    }}
                                    startIcon={<FontAwesomeIcon icon={faBuildingColumns} />}
                                    sx={{
                                        borderRadius: '50px',
                                        height: 'var(--control-height)',
                                        textTransform: 'none',
                                        px: { xs: 1, sm: 2.5 },
                                        fontSize: '0.85rem',
                                        borderColor: 'color-mix(in srgb, var(--destructive) 40%, transparent)',
                                        color: 'var(--loss)',
                                        bgcolor: 'color-mix(in srgb, var(--destructive) 8%, transparent)',
                                        '&:hover': {
                                            bgcolor: 'color-mix(in srgb, var(--destructive) 15%, transparent)',
                                            borderColor: 'color-mix(in srgb, var(--destructive) 60%, transparent)',
                                        }
                                    }}
                                >
                                    Reconcile Demat
                                    <Box component="span" sx={{
                                        ml: 1,
                                        px: 1,
                                        py: 0.2,
                                        borderRadius: '10px',
                                        bgcolor: 'var(--destructive)',
                                        color: 'var(--highlight)',
                                        fontSize: '0.65rem',
                                        fontWeight: 700
                                    }}>
                                        {totalDiscrepancies}
                                    </Box>
                                </Button>
                            )}

                            {/* Rebalance Button */}
                            <Button
                                variant="contained"
                                className="btn-gradient"
                                onClick={() => setRebalanceOpen(true)}
                                startIcon={<FontAwesomeIcon icon={faScaleBalanced} />}
                                sx={{
                                    borderRadius: '50px',
                                    height: 'var(--control-height)',
                                    textTransform: 'none',
                                    px: { xs: 1, sm: 3 },
                                    fontSize: '0.85rem',
                                    boxShadow: '0 0 15px color-mix(in srgb, var(--accent-indigo) 30%, transparent)',
                                }}
                            >
                                Rebalance
                            </Button>
                        </>
                    )}
                    
                    <SegmentedControl
                        value={view}
                        exclusive
                        onChange={handleViewChange}
                        aria-label="portfolio view"
                    >
                        <ToggleButton value="current">
                            Current <span className="hidden sm:inline">&nbsp;Holdings</span>
                        </ToggleButton>
                        <ToggleButton value="historical">
                            Historical <span className="hidden sm:inline">&nbsp;Holdings</span>
                        </ToggleButton>
                    </SegmentedControl>
                </Box>
            </div>

            <section className="animate-fade-in-up">
                {view === 'current' ? (
                     <HoldingsTable holdings={currentHoldings} privacyMode={privacyMode} onSymbolClick={handleSymbolClick} />
                ) : history.isPending ? (
                    <HistoricalLoading />
                ) : !history.data ? (
                    <button onClick={() => history.refetch()}>Retry loading historical holdings</button>
                ) : (
                    <HistoricalHoldingsTable holdings={history.data} privacyMode={privacyMode} onSymbolClick={handleSymbolClick} />
                )}
            </section>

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

        </div>
    );
}
