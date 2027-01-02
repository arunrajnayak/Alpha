'use client';

import CountBadge from '@/components/ui/CountBadge';
import { BrokerGrid, PreferenceGrid, Preferences, Freshness } from './SettingsGrids';
import { useState, useEffect, useCallback } from 'react';
import { Button, Chip, Input, Spinner, TextField } from '@heroui/react';
import { ExternalLink, KeyRound, RefreshCw, Store } from 'lucide-react';
import { SettingsSection } from './SettingsLayout';
import { notify } from '@/components/ui/toast';
import { InteractiveCard } from '@/components/ui/MotionPrimitives';

import { initializeJob, triggerRecalculatePortfolio } from '@/app/actions';
import { setDataLockDate } from '@/app/actions/settings';
import { refreshSectorMappings } from '@/app/actions/sectors';
import {
    getUpstoxTokenStatus,
    getZerodhaSessionStatus,
    disconnectZerodhaSession,
    syncZerodhaOrdersNow,
} from '@/app/actions/auth';
import type { ZerodhaTokenStatus } from '@/lib/kite-client';
import DataFreshnessCard from './DataFreshnessCard';
import type { LastCronRun } from '@/app/actions/screener';
import { useLiveData } from '@/context/LiveDataContext';

interface FreshnessData {
    latestPriceDate: string | null;
    priceCount: number;
    latestRankDate: { filtered: string | null; all: string | null };
    rankCount: { filtered: number; all: number };
    totalPriceDates: number;
    totalRankDates: number;
    lastCronRun: LastCronRun | null;
}

function StatusChip({
    connected,
    expiringSoon,
}: {
    connected?: boolean;
    expiringSoon?: boolean;
}) {
    const tone = !connected
        ? 'bg-destructive/10 text-destructive border-destructive/20'
        : expiringSoon
        ? 'bg-warning-text/10 text-warning-text border-warning-text/20'
        : 'bg-positive/10 text-positive border-positive/20';

    return (
        <Chip
            size="sm"
            variant="soft"
            className={`alpha-enter h-[22px] px-2 text-[10px] font-semibold rounded-full border ${tone}`}
        >
            <Chip.Label className="px-0">{connected ? 'Connected' : 'Disconnected'}</Chip.Label>
        </Chip>
    );
}

export default function SettingsClient({
    initialDataLockDate,
    freshness,
}: {
    initialDataLockDate: string | null;
    freshness: FreshnessData | null;
}) {
    const { privacyMode } = useLiveData();
    const [recalcJobId, setRecalcJobId] = useState<string | null>(null);

    const [dataLockDate, setDataLockDateState] = useState<string>(initialDataLockDate || '');
    const [isSavingLock, setIsSavingLock] = useState(false);

    const [isRefreshingSectors, setIsRefreshingSectors] = useState(false);
    const [sectorCount, setSectorCount] = useState<number | null>(null);

    const [tokenStatus, setTokenStatus] = useState<{
        hasToken: boolean;
        isAnalyticsToken: boolean;
        expiresAt: Date | null;
        hoursRemaining: number | null;
        isExpiringSoon: boolean;
        statusMessage: string;
    } | null>(null);
    const [isLoadingToken, setIsLoadingToken] = useState(true);

    const [zerodhaStatus, setZerodhaStatus] = useState<ZerodhaTokenStatus | null>(null);
    const [isLoadingZerodha, setIsLoadingZerodha] = useState(true);
    const [isSyncingOrders, setIsSyncingOrders] = useState(false);
    const [isDisconnectingZerodha, setIsDisconnectingZerodha] = useState(false);

    const fetchTokenStatus = useCallback(async () => {
        try {
            const status = await getUpstoxTokenStatus();
            setTokenStatus(status);
        } catch (error) {
            console.error('Failed to fetch Upstox token status:', error);
        } finally {
            setIsLoadingToken(false);
        }
    }, []);

    const fetchZerodhaStatus = useCallback(async () => {
        try {
            const status = await getZerodhaSessionStatus();
            setZerodhaStatus(status);
        } catch (error) {
            console.error('Failed to fetch Zerodha token status:', error);
        } finally {
            setIsLoadingZerodha(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        getUpstoxTokenStatus()
            .then((status) => { if (active) setTokenStatus(status); })
            .catch((error) => { console.error('Failed to fetch Upstox token status:', error); })
            .finally(() => { if (active) setIsLoadingToken(false); });
        getZerodhaSessionStatus()
            .then((status) => { if (active) setZerodhaStatus(status); })
            .catch((error) => { console.error('Failed to fetch Zerodha token status:', error); })
            .finally(() => { if (active) setIsLoadingZerodha(false); });

        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            if (params.get('zerodha_connected') === 'true') {
                const user = params.get('zerodha_user') || 'account';
                notify.success(`Connected to Zerodha (${user}) successfully!`);
                window.history.replaceState({}, '', window.location.pathname);
            } else if (params.get('zerodha_error')) {
                notify.error(`Zerodha Error: ${params.get('zerodha_error')}`);
                window.history.replaceState({}, '', window.location.pathname);
            }
        }

        const interval = setInterval(() => {
            fetchTokenStatus();
            fetchZerodhaStatus();
        }, 5 * 60 * 1000);
        return () => {
            active = false;
            clearInterval(interval);
        };
    }, [fetchTokenStatus, fetchZerodhaStatus]);

    const handleRecomputeSnapshots = async () => {
        if (recalcJobId) return;
        try {
            const id = await initializeJob('RECALCULATE');
            setRecalcJobId(id);
            notify.info('Recalculation started...');
            await triggerRecalculatePortfolio(id);
            notify.success('Snapshots recomputed successfully!');
        } catch (e) {
            notify.error('Error: ' + (e as Error).message);
        } finally {
            setRecalcJobId(null);
        }
    };

    const handleSaveDataLock = async (overrideDate?: string) => {
        const nextDate = overrideDate ?? dataLockDate;
        setIsSavingLock(true);
        try {
            await setDataLockDate(nextDate || null);
            notify.success(nextDate ? `Data locked until ${nextDate}` : 'Data lock removed');
        } catch (e) {
            notify.error('Error: ' + (e as Error).message);
        } finally {
            setIsSavingLock(false);
        }
    };

    const handleRefreshSectors = async () => {
        setIsRefreshingSectors(true);
        const toastId = notify.info('Refreshing sector data from Upstox...', { isLoading: true, timeout: 0 });
        try {
            const result = await refreshSectorMappings();
            if (result.success) {
                setSectorCount(result.count);
                const msg = result.rateLimited
                    ? `Rate-limited after updating ${result.updated} stocks (${result.remaining} remaining).`
                    : result.remaining > 0
                    ? `Updated ${result.updated} stocks (${result.remaining} remaining in monthly cycle).`
                    : `Sector data refreshed! ${result.count} stocks mapped (${result.pruned} pruned).`;
                notify.update(toastId, msg, result.rateLimited ? 'info' : 'success', { isLoading: false });
            } else {
                notify.update(toastId, 'Error: ' + result.error, 'error', { isLoading: false });
            }
        } finally {
            setIsRefreshingSectors(false);
        }
    };

    const handleDisconnectZerodha = async () => {
        setIsDisconnectingZerodha(true);
        try {
            await disconnectZerodhaSession();
            await fetchZerodhaStatus();
            notify.info('Zerodha session disconnected.');
        } catch (e) {
            notify.error('Error disconnecting Zerodha: ' + (e as Error).message);
        } finally {
            setIsDisconnectingZerodha(false);
        }
    };

    const handleSyncOrdersNow = async () => {
        if (isSyncingOrders) return;
        setIsSyncingOrders(true);
        const toastId = notify.info("Fetching today's executed orders from Zerodha...", { isLoading: true, timeout: 0 });
        try {
            const result = await syncZerodhaOrdersNow();
            if (result.success) {
                notify.update(toastId, result.message, 'success', { isLoading: false });
            } else {
                notify.update(toastId, `Sync failed: ${result.message}`, 'error', { isLoading: false });
            }
        } catch (e) {
            notify.update(toastId, 'Sync error: ' + (e as Error).message, 'error', { isLoading: false });
        } finally {
            setIsSyncingOrders(false);
        }
    };

    return (
        <>
            {/* Broker Integrations: Upstox & Zerodha */}
            <SettingsSection>
                <BrokerGrid>
                    {/* Upstox Card */}
                    <InteractiveCard className="glass-card panel-body flex flex-col justify-between">
                        <div className="flex flex-col gap-2 md:gap-3">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="panel-title flex items-center gap-2">
                                    <span className="p-1.5 bg-chart-8/10 rounded-lg text-chart-8-text">
                                        <KeyRound className="size-3.5" aria-hidden />
                                    </span>
                                    Upstox (Market Data)
                                </h2>
                                {isLoadingToken ? (
                                    <Spinner size="sm" className="text-axis" />
                                ) : (
                                    <StatusChip
                                        key={String(tokenStatus?.hasToken)}
                                        connected={tokenStatus?.hasToken}
                                        expiringSoon={tokenStatus?.isExpiringSoon}
                                    />
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex-1 h-1 bg-accent rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full transition-all ${
                                            !tokenStatus?.hasToken
                                                ? 'bg-destructive'
                                                : tokenStatus.isExpiringSoon
                                                ? 'bg-warning'
                                                : 'bg-positive'
                                        }`}
                                        style={{
                                            width: tokenStatus?.hasToken
                                                ? tokenStatus.isAnalyticsToken
                                                    ? '100%'
                                                    : tokenStatus.hoursRemaining !== null
                                                    ? `${Math.min(100, (tokenStatus.hoursRemaining / 24) * 100)}%`
                                                    : '0%'
                                                : '0%',
                                        }}
                                    />
                                </div>
                                <span className="text-xs text-dim whitespace-nowrap">
                                    {tokenStatus?.hasToken
                                        ? tokenStatus.isAnalyticsToken
                                            ? 'Analytics Token (1-yr)'
                                            : tokenStatus.hoursRemaining !== null
                                            ? `${tokenStatus.hoursRemaining.toFixed(1)}h left`
                                            : 'Connected'
                                        : 'No token'}
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Live quotes and screener history
                            </p>
                        </div>
                    </InteractiveCard>

                    {/* Zerodha Kite Card */}
                    <InteractiveCard className="glass-card panel-body flex flex-col justify-between">
                        <div className="flex flex-col gap-2 md:gap-3">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="panel-title flex items-center gap-2">
                                    <span className="p-1.5 bg-warning/10 rounded-lg text-warning-text">
                                        <KeyRound className="size-3.5" aria-hidden />
                                    </span>
                                    Zerodha Kite (Execution)
                                </h2>
                                {isLoadingZerodha ? (
                                    <Spinner size="sm" className="text-axis" />
                                ) : (
                                    <StatusChip
                                        connected={zerodhaStatus?.hasToken}
                                        expiringSoon={zerodhaStatus?.isExpiringSoon}
                                    />
                                )}
                            </div>

                            {zerodhaStatus?.hasToken && zerodhaStatus.hoursRemaining !== null && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="flex-1 h-1 bg-accent rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full transition-[width] ${
                                                zerodhaStatus.isExpiringSoon ? 'bg-warning' : 'bg-positive'
                                            }`}
                                            style={{
                                                width: `${Math.max(0, Math.min(100, (zerodhaStatus.hoursRemaining / 24) * 100))}%`,
                                            }}
                                        />
                                    </div>
                                    <span className="text-xs text-dim whitespace-nowrap">
                                        {zerodhaStatus.hoursRemaining.toFixed(1)}h left
                                    </span>
                                </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                                <p className="text-xs text-muted-foreground">
                                    {zerodhaStatus?.hasToken
                                        ? `User: ${zerodhaStatus.userName || zerodhaStatus.userId}`
                                        : 'Connect Kite session for daily order & trade sync.'}
                                </p>

                                <div className="flex flex-wrap items-center gap-2">
                                    {zerodhaStatus?.hasToken ? (
                                        <>
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                onPress={handleSyncOrdersNow}
                                                isDisabled={isSyncingOrders}
                                                className="btn-gradient h-7 min-h-7 text-xs px-3"
                                            >
                                                {isSyncingOrders ? (
                                                    <Spinner size="sm" color="current" />
                                                ) : (
                                                    <RefreshCw className="size-3.5" aria-hidden />
                                                )}
                                                {isSyncingOrders ? 'Syncing...' : 'Sync Orders'}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onPress={handleDisconnectZerodha}
                                                isDisabled={isDisconnectingZerodha}
                                                className="text-loss h-7 min-h-7 text-xs px-2"
                                            >
                                                Disconnect
                                            </Button>
                                        </>
                                    ) : zerodhaStatus?.loginUrl ? (
                                        <a
                                            href={zerodhaStatus.loginUrl}
                                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-control)] bg-warning hover:bg-warning-strong text-slate-950 font-semibold text-xs transition-colors"
                                        >
                                            Connect Zerodha
                                            <ExternalLink className="size-3.5" aria-hidden />
                                        </a>
                                    ) : (
                                        <span className="text-xs text-warning-text/80">
                                            Configure ZERODHA_API_KEY
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </InteractiveCard>
                </BrokerGrid>
            </SettingsSection>

            {/* System Preferences + Data Freshness */}
            <SettingsSection>
                <PreferenceGrid>
                    <Preferences>
                        <div className="glass-card panel-body h-full">
                            <div className="flex flex-col gap-2 md:gap-4">
                                <div>
                                    <h2 className="panel-title flex items-center gap-2">
                                        <span className="p-1.5 bg-success/10 rounded-lg text-gain">
                                            <Store className="size-3.5" aria-hidden />
                                        </span>
                                        System Preferences
                                    </h2>
                                </div>

                                {/* Data Lock Setting */}
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2.5 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                                    <div>
                                        <h3 className="text-sm font-medium text-foreground">Data Lock</h3>
                                        <p className="page-subtitle mt-0.5">
                                            Prevent changes to historical data up to this date.
                                        </p>
                                    </div>
                                    <div className="flex gap-2 items-center flex-wrap">
                                        <TextField aria-label="Data lock date" isDisabled={privacyMode} className="min-w-[148px]">
                                            <Input
                                                type="date"
                                                value={dataLockDate}
                                                onChange={(e) => setDataLockDateState(e.target.value)}
                                                className="alpha-field h-8 text-xs text-highlight bg-glass-fill border border-border"
                                            />
                                        </TextField>
                                        {!privacyMode && (
                                            <>
                                                <Button
                                                    variant="primary"
                                                    size="sm"
                                                    onPress={() => void handleSaveDataLock()}
                                                    isDisabled={isSavingLock}
                                                    className="btn-gradient h-8 min-h-8 px-3"
                                                >
                                                    Save
                                                </Button>
                                                {dataLockDate && (
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onPress={() => {
                                                            setDataLockDateState('');
                                                            void handleSaveDataLock('');
                                                        }}
                                                        className="text-loss h-8 min-h-8 px-2"
                                                    >
                                                        Clear
                                                    </Button>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Recompute Snapshots Setting */}
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2.5 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                                    <div>
                                        <h3 className="text-sm font-medium text-foreground">Recompute Snapshots</h3>
                                        <p className="page-subtitle mt-0.5">Uses the full trade history.</p>
                                    </div>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        onPress={() => void handleRecomputeSnapshots()}
                                        isDisabled={!!recalcJobId}
                                        className="btn-gradient h-9 px-3.5"
                                    >
                                        {recalcJobId ? (
                                            <Spinner size="sm" color="current" />
                                        ) : (
                                            <RefreshCw className="size-3.5" aria-hidden />
                                        )}
                                        {recalcJobId ? 'Running...' : 'Recompute'}
                                    </Button>
                                </div>

                                {/* Refresh Sectors Setting */}
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2.5 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                                    <div>
                                        <h3 className="text-sm font-medium text-foreground">Refresh Sector Data</h3>
                                        <p className="page-subtitle mt-0.5">
                                            Update sector mappings from Upstox.
                                            {sectorCount !== null && (
                                                <span className="text-warning-text"> <CountBadge>{sectorCount} stocks mapped</CountBadge></span>
                                            )}
                                        </p>
                                    </div>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        onPress={() => void handleRefreshSectors()}
                                        isDisabled={isRefreshingSectors}
                                        className="h-9 px-3.5 bg-warning hover:bg-warning-strong text-slate-950 font-semibold"
                                    >
                                        {isRefreshingSectors ? (
                                            <Spinner size="sm" color="current" />
                                        ) : (
                                            <RefreshCw className="size-3.5" aria-hidden />
                                        )}
                                        {isRefreshingSectors ? 'Refreshing...' : 'Refresh Sectors'}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </Preferences>

                    {freshness && (
                        <Freshness>
                            <DataFreshnessCard freshness={freshness} />
                        </Freshness>
                    )}
                </PreferenceGrid>
            </SettingsSection>
        </>
    );
}
