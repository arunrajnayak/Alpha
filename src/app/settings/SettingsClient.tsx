'use client';

import { useState, useEffect, useCallback } from 'react';
import { faStore, faBolt, faKey, faFingerprint, faShieldHalved, faEye } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    Button, TextField, Snackbar, Alert, CircularProgress, Switch, Chip
} from '@mui/material';
import { SettingsSection } from './SettingsLayout';
import RefreshIcon from '@mui/icons-material/Refresh';
import SyncIcon from '@mui/icons-material/Sync';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import FingerprintIcon from '@mui/icons-material/Fingerprint';

import { initializeJob, triggerRecalculatePortfolio } from '@/app/actions';
import { setDataLockDate } from '@/app/actions/settings';
import { refreshSectorMappings } from '@/app/actions/sectors';
import { 
    getUpstoxTokenStatus, 
    getZerodhaSessionStatus, 
    disconnectZerodhaSession, 
    syncZerodhaOrdersNow 
} from '@/app/actions/auth';
import type { ZerodhaTokenStatus } from '@/lib/kite-client';
import { useLiveData } from '@/context/LiveDataContext';
import DataFreshnessCard from './DataFreshnessCard';
import type { LastCronRun } from '@/app/actions/screener';
import {
    isDesktopDevice,
    isBiometricSupported,
    isBiometricEnrolled,
    isBiometricRequirementEnabled,
    setBiometricRequirementEnabled,
    registerBiometric,
    testBiometric,
    removeBiometric,
} from '@/lib/biometrics';

interface FreshnessData {
    latestPriceDate: string | null;
    priceCount: number;
    latestRankDate: { filtered: string | null; all: string | null };
    rankCount: { filtered: number; all: number };
    totalPriceDates: number;
    totalRankDates: number;
    lastCronRun: LastCronRun | null;
}

export default function SettingsClient({
    initialDataLockDate,
    freshness,
}: {
    initialDataLockDate: string | null;
    freshness: FreshnessData | null;
}) {
    // --- Common State ---
    const [recalcJobId, setRecalcJobId] = useState<string | null>(null);
    const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({ 
        open: false, message: '', severity: 'success' 
    });

    // --- Data Lock State ---
    const [dataLockDate, setDataLockDateState] = useState<string>(initialDataLockDate || '');
    const [isSavingLock, setIsSavingLock] = useState(false);

    // --- Sector Refresh State ---
    const [isRefreshingSectors, setIsRefreshingSectors] = useState(false);
    const [sectorCount, setSectorCount] = useState<number | null>(null);

    // --- Streaming State ---
    const { streamingEnabled, setStreamingEnabled, streamStatus, isStreaming } = useLiveData();

    // --- Upstox Authentication State ---
    const [tokenStatus, setTokenStatus] = useState<{
        hasToken: boolean;
        isAnalyticsToken: boolean;
        expiresAt: Date | null;
        hoursRemaining: number | null;
        isExpiringSoon: boolean;
        statusMessage: string;
    } | null>(null);
    const [isLoadingToken, setIsLoadingToken] = useState(true);

    // --- Zerodha Authentication State ---
    const [zerodhaStatus, setZerodhaStatus] = useState<ZerodhaTokenStatus | null>(null);
    const [isLoadingZerodha, setIsLoadingZerodha] = useState(true);
    const [isSyncingOrders, setIsSyncingOrders] = useState(false);
    const [isDisconnectingZerodha, setIsDisconnectingZerodha] = useState(false);

    // --- Biometric Authentication State ---
    const [isDesktop, setIsDesktop] = useState(false);
    const [bioSupported, setBioSupported] = useState(false);
    const [bioEnrolled, setBioEnrolled] = useState(false);
    const [bioRequirementEnabled, setBioRequirementEnabled] = useState(true);
    const [isRegisteringBio, setIsRegisteringBio] = useState(false);
    const [isTestingBio, setIsTestingBio] = useState(false);

    useEffect(() => {
        const desktop = isDesktopDevice();
        setIsDesktop(desktop);
        if (desktop) {
            isBiometricSupported().then(supported => {
                setBioSupported(supported);
                setBioEnrolled(isBiometricEnrolled());
                setBioRequirementEnabled(isBiometricRequirementEnabled());
            });
        }
    }, []);

    // Fetch Upstox token status on mount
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

    // Fetch Zerodha token status on mount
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
        fetchTokenStatus();
        fetchZerodhaStatus();

        // Check URL params for Zerodha redirect feedback
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            if (params.get('zerodha_connected') === 'true') {
                const user = params.get('zerodha_user') || 'account';
                setSnackbar({ open: true, message: `Connected to Zerodha (${user}) successfully!`, severity: 'success' });
                window.history.replaceState({}, '', window.location.pathname);
            } else if (params.get('zerodha_error')) {
                setSnackbar({ open: true, message: `Zerodha Error: ${params.get('zerodha_error')}`, severity: 'error' });
                window.history.replaceState({}, '', window.location.pathname);
            }
        }

        const interval = setInterval(() => {
            fetchTokenStatus();
            fetchZerodhaStatus();
        }, 5 * 60 * 1000);
        return () => clearInterval(interval);
    }, [fetchTokenStatus, fetchZerodhaStatus]);

    // --- Handlers ---
    const handleRecomputeSnapshots = async () => {
        if (recalcJobId) return;

        try {
            const id = await initializeJob('RECALCULATE');
            setRecalcJobId(id);
            setSnackbar({ open: true, message: 'Recalculation started...', severity: 'info' });
            
            await triggerRecalculatePortfolio(id);
            setSnackbar({ open: true, message: 'Snapshots recomputed successfully!', severity: 'success' });
        } catch (e) {
            setSnackbar({ open: true, message: 'Error: ' + (e as Error).message, severity: 'error' });
        }
    };

    const handleSaveDataLock = async () => {
        setIsSavingLock(true);
        try {
            await setDataLockDate(dataLockDate || null);
            setSnackbar({ open: true, message: dataLockDate ? `Data locked until ${dataLockDate}` : 'Data lock removed', severity: 'success' });
        } catch (e) {
            setSnackbar({ open: true, message: 'Error: ' + (e as Error).message, severity: 'error' });
        } finally {
            setIsSavingLock(false);
        }
    };

    const handleRefreshSectors = async () => {
        setIsRefreshingSectors(true);
        setSnackbar({ open: true, message: 'Refreshing sector data from Upstox...', severity: 'info' });
        try {
            const result = await refreshSectorMappings();
            if (result.success) {
                setSectorCount(result.count);
                const msg = result.rateLimited
                    ? `Rate-limited after updating ${result.updated} stocks (${result.remaining} remaining).`
                    : result.remaining > 0
                        ? `Updated ${result.updated} stocks (${result.remaining} remaining in monthly cycle).`
                        : `Sector data refreshed! ${result.count} stocks mapped (${result.pruned} pruned).`;
                setSnackbar({ open: true, message: msg, severity: result.rateLimited ? 'info' : 'success' });
            } else {
                setSnackbar({ open: true, message: 'Error: ' + result.error, severity: 'error' });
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
            setSnackbar({ open: true, message: 'Zerodha session disconnected.', severity: 'info' });
        } catch (e) {
            setSnackbar({ open: true, message: 'Error disconnecting Zerodha: ' + (e as Error).message, severity: 'error' });
        } finally {
            setIsDisconnectingZerodha(false);
        }
    };

    const handleSyncOrdersNow = async () => {
        if (isSyncingOrders) return;
        setIsSyncingOrders(true);
        setSnackbar({ open: true, message: 'Fetching today\'s executed orders from Zerodha...', severity: 'info' });
        try {
            const result = await syncZerodhaOrdersNow();
            if (result.success) {
                setSnackbar({ open: true, message: result.message, severity: 'success' });
            } else {
                setSnackbar({ open: true, message: `Sync failed: ${result.message}`, severity: 'error' });
            }
        } catch (e) {
            setSnackbar({ open: true, message: 'Sync error: ' + (e as Error).message, severity: 'error' });
        } finally {
            setIsSyncingOrders(false);
        }
    };

    const handleRegisterBio = async () => {
        setIsRegisteringBio(true);
        try {
            const res = await registerBiometric();
            if (res.success) {
                setBioEnrolled(true);
                setBioRequirementEnabled(true);
                setSnackbar({ open: true, message: 'Fingerprint registered successfully for this device!', severity: 'success' });
            } else if (!res.cancelled) {
                setSnackbar({ open: true, message: res.error || 'Failed to register fingerprint.', severity: 'error' });
            }
        } finally {
            setIsRegisteringBio(false);
        }
    };

    const handleTestBio = async () => {
        setIsTestingBio(true);
        try {
            const res = await testBiometric();
            if (res.success) {
                setSnackbar({ open: true, message: 'Fingerprint verification succeeded!', severity: 'success' });
            } else if (!res.cancelled) {
                setSnackbar({ open: true, message: res.error || 'Verification failed.', severity: 'error' });
            }
        } finally {
            setIsTestingBio(false);
        }
    };

    const handleToggleBioRequirement = (enabled: boolean) => {
        setBiometricRequirementEnabled(enabled);
        setBioRequirementEnabled(enabled);
        setSnackbar({
            open: true,
            message: enabled
                ? 'Fingerprint required to turn off Privacy Mode on desktop.'
                : 'Fingerprint requirement paused.',
            severity: 'info',
        });
    };

    const handleRemoveBio = () => {
        removeBiometric();
        setBioEnrolled(false);
        setSnackbar({ open: true, message: 'Fingerprint removed from this device.', severity: 'info' });
    };

    return (
        <>
            {/* Broker Integrations: Upstox & Zerodha */}
            <SettingsSection>
                <div className="panel-grid grid-cols-1 md:grid-cols-2">
                    {/* Upstox Card */}
                    <div className="glass-card panel-body flex flex-col justify-between">
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                                <h2 className="panel-title flex items-center gap-2">
                                    <span className="p-1.5 bg-chart-8/10 rounded-lg text-chart-8-text">
                                        <FontAwesomeIcon icon={faKey} className="w-3.5 h-3.5" />
                                    </span>
                                    Upstox (Market Data)
                                </h2>
                                {isLoadingToken ? (
                                    <CircularProgress size={14} sx={{ color: 'var(--axis)' }} />
                                ) : (
                                    <Chip
                                        label={tokenStatus?.hasToken ? 'Connected' : 'Disconnected'}
                                        size="small"
                                        sx={{
                                            backgroundColor: tokenStatus?.hasToken 
                                                ? (tokenStatus.isExpiringSoon ? 'color-mix(in srgb, var(--warning-text) 10%, transparent)' : 'color-mix(in srgb, var(--positive) 10%, transparent)')
                                                : 'color-mix(in srgb, var(--destructive) 10%, transparent)',
                                            color: tokenStatus?.hasToken 
                                                ? (tokenStatus.isExpiringSoon ? 'var(--warning-text)' : 'var(--positive)')
                                                : 'var(--destructive)',
                                            border: `1px solid ${tokenStatus?.hasToken 
                                                ? (tokenStatus.isExpiringSoon ? 'color-mix(in srgb, var(--warning-text) 20%, transparent)' : 'color-mix(in srgb, var(--positive) 20%, transparent)')
                                                : 'color-mix(in srgb, var(--destructive) 20%, transparent)'}`,
                                            fontWeight: 600,
                                            fontSize: '0.65rem',
                                            height: '22px'
                                        }}
                                    />
                                )}
                            </div>

                            {/* Token Status Bar */}
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex-1 h-1 bg-accent rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full transition-all ${
                                            !tokenStatus?.hasToken ? 'bg-destructive' :
                                            tokenStatus.isExpiringSoon ? 'bg-warning' : 'bg-positive'
                                        }`}
                                        style={{ width: tokenStatus?.hasToken
                                            ? (tokenStatus.isAnalyticsToken
                                                ? '100%'
                                                : tokenStatus.hoursRemaining !== null
                                                    ? `${Math.min(100, (tokenStatus.hoursRemaining / 24) * 100)}%`
                                                    : '0%')
                                            : '0%'
                                        }}
                                    />
                                </div>
                                <span className="text-xs text-dim whitespace-nowrap">
                                    {tokenStatus?.hasToken
                                        ? (tokenStatus.isAnalyticsToken
                                            ? 'Analytics Token (1-yr)'
                                            : tokenStatus.hoursRemaining !== null
                                                ? `${tokenStatus.hoursRemaining.toFixed(1)}h left`
                                                : 'Connected')
                                        : 'No token'}
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Powers real-time websocket price streams and screener historical candles.
                            </p>
                        </div>
                    </div>

                    {/* Zerodha Kite Card */}
                    <div className="glass-card panel-body flex flex-col justify-between">
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                                <h2 className="panel-title flex items-center gap-2">
                                    <span className="p-1.5 bg-warning/10 rounded-lg text-warning-text">
                                        <FontAwesomeIcon icon={faKey} className="w-3.5 h-3.5" />
                                    </span>
                                    Zerodha Kite (Execution)
                                </h2>
                                {isLoadingZerodha ? (
                                    <CircularProgress size={14} sx={{ color: 'var(--axis)' }} />
                                ) : (
                                    <Chip
                                        label={zerodhaStatus?.hasToken ? 'Connected' : 'Disconnected'}
                                        size="small"
                                        sx={{
                                            backgroundColor: zerodhaStatus?.hasToken 
                                                ? (zerodhaStatus.isExpiringSoon ? 'color-mix(in srgb, var(--warning-text) 10%, transparent)' : 'color-mix(in srgb, var(--positive) 10%, transparent)')
                                                : 'color-mix(in srgb, var(--destructive) 10%, transparent)',
                                            color: zerodhaStatus?.hasToken 
                                                ? (zerodhaStatus.isExpiringSoon ? 'var(--warning-text)' : 'var(--positive)')
                                                : 'var(--destructive)',
                                            border: `1px solid ${zerodhaStatus?.hasToken 
                                                ? (zerodhaStatus.isExpiringSoon ? 'color-mix(in srgb, var(--warning-text) 20%, transparent)' : 'color-mix(in srgb, var(--positive) 20%, transparent)')
                                                : 'color-mix(in srgb, var(--destructive) 20%, transparent)'}`,
                                            fontWeight: 600,
                                            fontSize: '0.65rem',
                                            height: '22px'
                                        }}
                                    />
                                )}
                            </div>

                            {/* Token Status Bar */}
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex-1 h-1 bg-accent rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full transition-all ${
                                            !zerodhaStatus?.hasToken ? 'bg-destructive' :
                                            zerodhaStatus.isExpiringSoon ? 'bg-warning' : 'bg-positive'
                                        }`}
                                        style={{ width: zerodhaStatus?.hasToken
                                            ? zerodhaStatus.hoursRemaining !== null
                                                ? `${Math.min(100, (zerodhaStatus.hoursRemaining / 24) * 100)}%`
                                                : '100%'
                                            : '0%'
                                        }}
                                    />
                                </div>
                                <span className="text-xs text-dim whitespace-nowrap">
                                    {zerodhaStatus?.hasToken
                                        ? zerodhaStatus.hoursRemaining !== null
                                            ? `${zerodhaStatus.hoursRemaining.toFixed(1)}h left`
                                            : 'Connected'
                                        : 'Disconnected'}
                                </span>
                            </div>

                            <div className="flex items-center justify-between pt-1">
                                <p className="text-xs text-muted-foreground">
                                    {zerodhaStatus?.hasToken 
                                        ? `User: ${zerodhaStatus.userName || zerodhaStatus.userId}`
                                        : 'Connect Kite session for daily order & trade sync.'}
                                </p>

                                <div className="flex flex-wrap items-center gap-2">
                                    {zerodhaStatus?.hasToken ? (
                                        <>
                                            <Button
                                                variant="contained"
                                                size="small"
                                                onClick={handleSyncOrdersNow}
                                                disabled={isSyncingOrders}
                                                startIcon={isSyncingOrders ? <CircularProgress size={12} color="inherit" /> : <SyncIcon fontSize="small" />}
                                                className="btn-gradient"
                                                sx={{ textTransform: 'none', height: '28px', fontSize: '0.75rem', px: 1.5 }}
                                            >
                                                {isSyncingOrders ? 'Syncing...' : 'Sync Orders'}
                                            </Button>
                                            <Button
                                                variant="text"
                                                size="small"
                                                onClick={handleDisconnectZerodha}
                                                disabled={isDisconnectingZerodha}
                                                sx={{ color: 'var(--loss)', height: '28px', fontSize: '0.75rem', minWidth: 'auto', px: 1 }}
                                            >
                                                Disconnect
                                            </Button>
                                        </>
                                    ) : zerodhaStatus?.loginUrl ? (
                                        <Button
                                            variant="contained"
                                            size="small"
                                            component="a"
                                            href={zerodhaStatus.loginUrl}
                                            endIcon={<OpenInNewIcon fontSize="small" />}
                                            sx={{ 
                                                textTransform: 'none', 
                                                height: '28px', 
                                                fontSize: '0.75rem',
                                                backgroundColor: 'var(--warning)',
                                                '&:hover': { backgroundColor: 'var(--warning-strong)' }
                                            }}
                                        >
                                            Connect Zerodha
                                        </Button>
                                    ) : (
                                        <span className="text-xs text-warning-text/80">Configure ZERODHA_API_KEY</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </SettingsSection>

            {/* System Preferences + Data Freshness (8/4 split on lg) */}
            <SettingsSection>
              <div className="panel-grid grid-cols-12">
                {/* System Preferences — left 8 cols */}
                <div className="col-span-12 lg:col-span-8">
                <div className="glass-card panel-body h-full">
                     <div className="flex flex-col gap-2 sm:gap-4">
                         <div>
                            <h2 className="panel-title flex items-center gap-2">
                                <span className="p-1.5 bg-success/10 rounded-lg text-gain">
                                    <FontAwesomeIcon icon={faStore} className="w-3.5 h-3.5" />
                                </span>
                                System Preferences
                            </h2>
                        </div>

                        {/* Real-time Streaming Setting */}
                        <div className="flex flex-wrap items-center justify-between bg-card-alt/40 p-2 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                            <div className="flex-1">
                                <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                                    <FontAwesomeIcon icon={faBolt} className="text-notice-text w-3 h-3" />
                                    Real-time Streaming
                                </h3>
                                <div className="flex items-center gap-2 mt-1">
                                    <div className={`w-1.5 h-1.5 rounded-full ${
                                        isStreaming ? 'bg-positive animate-pulse' :
                                        streamStatus === 'connecting' || streamStatus === 'reconnecting' ? 'bg-notice animate-pulse' :
                                        streamStatus === 'error' ? 'bg-destructive' : 'bg-dim'
                                    }`}></div>
                                    <span className="text-xs text-muted-foreground">
                                        {isStreaming ? 'Connected' : 
                                         streamStatus === 'connecting' ? 'Connecting...' :
                                         streamStatus === 'reconnecting' ? 'Reconnecting...' :
                                         streamStatus === 'error' ? 'Error - polling fallback' :
                                         streamingEnabled ? 'Disconnected' : 'Polling (30s)'}
                                    </span>
                                </div>
                            </div>
                            <Switch
                                checked={streamingEnabled}
                                onChange={(e) => setStreamingEnabled(e.target.checked)}
                                size="small"
                                sx={{
                                    '& .MuiSwitch-switchBase.Mui-checked': { color: 'var(--positive)' },
                                    '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: 'var(--positive)' },
                                }}
                            />
                        </div>

                        {/* Data Lock Setting */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                             <div>
                                <h3 className="text-sm font-medium text-foreground">Data Lock</h3>
                                <p className="text-xs text-dim mt-0.5">Prevent changes to historical data up to this date.</p>
                            </div>
                            <div className="flex gap-2 items-center flex-wrap">
                                 <TextField
                                     size="small"
                                     type="date"
                                     value={dataLockDate}
                                     onChange={(e) => setDataLockDateState(e.target.value)}
                                     sx={{ 
                                         minWidth: '140px',
                                         '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' },
                                         '& .MuiInputBase-input': { py: '6px' }
                                     }}
                                     slotProps={{
                                         input: { sx: { color: 'var(--highlight)', fontSize: '0.8rem' } },
                                         inputLabel: { shrink: true, sx: { color: 'var(--axis)' } }
                                     }} />
                                 <Button
                                    variant="contained"
                                    onClick={handleSaveDataLock}
                                    disabled={isSavingLock}
                                    size="small"
                                    className="btn-gradient"
                                    sx={{ textTransform: 'none', height: '32px', minWidth: '60px' }}
                                >
                                    Save
                                </Button>
                                {dataLockDate && (
                                    <Button
                                        variant="text"
                                        size="small"
                                        onClick={() => { setDataLockDateState(''); handleSaveDataLock(); }}
                                        sx={{ color: 'var(--loss)', minWidth: 'auto', px: 1, height: '32px' }}
                                    >
                                        Clear
                                    </Button>
                                )}
                            </div>
                        </div>

                        {/* Default Privacy Mode Setting */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                            <div className="flex-1">
                                <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                                    <FontAwesomeIcon icon={faShieldHalved} className="text-brand-highlight-text w-3.5 h-3.5" />
                                    Default Privacy Mode
                                </h3>
                                <p className="text-xs text-dim mt-0.5">
                                    All monetary values and portfolio metrics are automatically masked when a new tab or session opens.
                                </p>
                            </div>
                            <Chip
                                label="Always ON"
                                size="small"
                                sx={{
                                    backgroundColor: 'color-mix(in srgb, var(--accent-violet) 15%, transparent)',
                                    color: 'var(--brand-highlight-light)',
                                    border: '1px solid color-mix(in srgb, var(--accent-violet) 30%, transparent)',
                                    fontWeight: 600,
                                    fontSize: '0.7rem',
                                    height: '24px',
                                }}
                            />
                        </div>

                        {/* Desktop Fingerprint Unlock Setting */}
                        <div className="flex flex-col bg-card-alt/40 p-2 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                <div className="flex-1">
                                    <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                                        <FontAwesomeIcon icon={faFingerprint} className="text-brand-highlight-text w-3.5 h-3.5" />
                                        Desktop Fingerprint Protection
                                    </h3>
                                    <p className="text-xs text-dim mt-0.5">
                                        {!isDesktop
                                            ? 'Active on desktop browsers only (Touch ID / Windows Hello).'
                                            : !bioSupported
                                            ? 'Hardware biometric sensor (Touch ID / Windows Hello) was not detected on this device.'
                                            : bioEnrolled
                                            ? 'Require fingerprint to turn off Privacy Mode on this computer.'
                                            : 'Touch ID / Windows Hello is available. Register your fingerprint to secure unmasking.'}
                                    </p>
                                </div>

                                {isDesktop && bioSupported && bioEnrolled && (
                                    <Switch
                                        checked={bioRequirementEnabled}
                                        onChange={(e) => handleToggleBioRequirement(e.target.checked)}
                                        size="small"
                                        sx={{
                                            '& .MuiSwitch-switchBase.Mui-checked': { color: 'var(--accent-violet)' },
                                            '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: 'var(--accent-violet)' },
                                        }}
                                    />
                                )}

                                {!isDesktop && (
                                    <Chip
                                        label="Desktop Only"
                                        size="small"
                                        sx={{
                                            backgroundColor: 'color-mix(in srgb, var(--axis) 10%, transparent)',
                                            color: 'var(--axis)',
                                            border: '1px solid color-mix(in srgb, var(--axis) 20%, transparent)',
                                            fontSize: '0.65rem',
                                            height: '22px',
                                        }}
                                    />
                                )}

                                {isDesktop && !bioSupported && (
                                    <Chip
                                        label="Not Supported"
                                        size="small"
                                        sx={{
                                            backgroundColor: 'color-mix(in srgb, var(--destructive) 10%, transparent)',
                                            color: 'var(--loss)',
                                            border: '1px solid color-mix(in srgb, var(--destructive) 20%, transparent)',
                                            fontSize: '0.65rem',
                                            height: '22px',
                                        }}
                                    />
                                )}
                            </div>

                            {/* Desktop Biometric Actions */}
                            {isDesktop && bioSupported && (
                                <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-border-subtle">
                                    {bioEnrolled ? (
                                        <>
                                            <Button
                                                variant="outlined"
                                                size="small"
                                                onClick={handleTestBio}
                                                disabled={isTestingBio}
                                                startIcon={isTestingBio ? <CircularProgress size={12} color="inherit" /> : <FingerprintIcon fontSize="small" />}
                                                sx={{
                                                    textTransform: 'none',
                                                    height: '28px',
                                                    fontSize: '0.75rem',
                                                    borderColor: 'color-mix(in srgb, var(--accent-violet) 40%, transparent)',
                                                    color: 'var(--brand-highlight-light)',
                                                    '&:hover': {
                                                        borderColor: 'var(--accent-violet)',
                                                        backgroundColor: 'color-mix(in srgb, var(--accent-violet) 10%, transparent)',
                                                    },
                                                }}
                                            >
                                                {isTestingBio ? 'Testing...' : 'Test Fingerprint'}
                                            </Button>

                                            <Button
                                                variant="outlined"
                                                size="small"
                                                onClick={handleRegisterBio}
                                                disabled={isRegisteringBio}
                                                sx={{
                                                    textTransform: 'none',
                                                    height: '28px',
                                                    fontSize: '0.75rem',
                                                    borderColor: 'var(--input)',
                                                    color: 'var(--subtle)',
                                                    '&:hover': {
                                                        borderColor: 'color-mix(in srgb, var(--highlight) 30%, transparent)',
                                                        backgroundColor: 'var(--glass-fill)',
                                                    },
                                                }}
                                            >
                                                {isRegisteringBio ? 'Registering...' : 'Re-register'}
                                            </Button>

                                            <Button
                                                variant="text"
                                                size="small"
                                                onClick={handleRemoveBio}
                                                sx={{
                                                    textTransform: 'none',
                                                    height: '28px',
                                                    fontSize: '0.75rem',
                                                    color: 'var(--loss)',
                                                    '&:hover': {
                                                        backgroundColor: 'color-mix(in srgb, var(--destructive) 10%, transparent)',
                                                    },
                                                }}
                                            >
                                                Remove
                                            </Button>
                                        </>
                                    ) : (
                                        <Button
                                            variant="contained"
                                            size="small"
                                            onClick={handleRegisterBio}
                                            disabled={isRegisteringBio}
                                            startIcon={isRegisteringBio ? <CircularProgress size={12} color="inherit" /> : <FingerprintIcon fontSize="small" />}
                                            sx={{
                                                textTransform: 'none',
                                                height: '28px',
                                                fontSize: '0.75rem',
                                                background: 'linear-gradient(135deg, var(--accent-violet) 0%, var(--accent-indigo) 100%)',
                                                color: 'var(--highlight)',
                                                '&:hover': {
                                                    background: 'linear-gradient(135deg, var(--brand-highlight-strong) 0%, var(--brand-secondary-strong) 100%)',
                                                },
                                            }}
                                        >
                                            {isRegisteringBio ? 'Registering...' : 'Register Fingerprint'}
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Recompute Snapshots Setting */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                            <div>
                                <h3 className="text-sm font-medium text-foreground">Recompute Snapshots</h3>
                                <p className="text-xs text-dim mt-0.5">Recalculate portfolio snapshots from trade history.</p>
                            </div>
                             <Button
                                variant="contained"
                                onClick={handleRecomputeSnapshots}
                                disabled={!!recalcJobId}
                                startIcon={!!recalcJobId ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon fontSize="small" />}
                                size="small"
                                className="btn-gradient"
                                sx={{ textTransform: 'none', height: '36px' }}
                            >
                                {!!recalcJobId ? 'Running...' : 'Recompute'}
                            </Button>
                        </div>

                        {/* Refresh Sectors Setting */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-card-alt/40 p-2 sm:p-3 rounded-xl border border-border-subtle gap-2 sm:gap-3">
                            <div>
                                <h3 className="text-sm font-medium text-foreground">Refresh Sector Data</h3>
                                <p className="text-xs text-dim mt-0.5">
                                    Fetch latest stock-to-sector mappings from Upstox (chunked monthly sync).
                                    {sectorCount !== null && <span className="text-warning-text"> ({sectorCount} stocks mapped)</span>}
                                </p>
                            </div>
                             <Button
                                variant="contained"
                                onClick={handleRefreshSectors}
                                disabled={isRefreshingSectors}
                                startIcon={isRefreshingSectors ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon fontSize="small" />}
                                size="small"
                                sx={{ textTransform: 'none', height: '36px', backgroundColor: 'var(--warning)', '&:hover': { backgroundColor: 'var(--warning-strong)' } }}
                            >
                                {isRefreshingSectors ? 'Refreshing...' : 'Refresh Sectors'}
                            </Button>
                        </div>

                    </div>
                </div>
                </div>{/* end col-span-8 */}

                {/* Data Freshness — right 4 cols */}
                {freshness && (
                  <div className="col-span-12 lg:col-span-4">
                    <DataFreshnessCard freshness={freshness} />
                  </div>
                )}
              </div>
            </SettingsSection>
            {/* Snackbar for feedback */}
            <Snackbar 
                open={snackbar.open} 
                autoHideDuration={4000} 
                onClose={() => setSnackbar({ ...snackbar, open: false })}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
                <Alert 
                    onClose={() => setSnackbar({ ...snackbar, open: false })} 
                    severity={snackbar.severity}
                    variant="filled"
                >
                    {snackbar.message}
                </Alert>
            </Snackbar>
        </>
    );
}
