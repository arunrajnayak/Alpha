'use client';

import { memo } from 'react';
import { motion, type Variants } from 'motion/react';
import { CalendarDays, Camera, RefreshCw } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { timings, revealViewport } from '@/lib/ui-motion';

interface LiveHeaderProps {
    marketOpen: boolean;
    lastRefreshed: Date | null;
    loading: boolean;
    downloading: boolean;
    onRefresh: () => void;
    onDownloadSnapshot: () => void;
    itemVariants: Variants;
    marketStatus?: 'OPEN' | 'CLOSED' | 'PRE_OPEN' | 'UNKNOWN';
    dataDate?: string;
}

const LiveHeader = memo(function LiveHeader({
    marketOpen,
    lastRefreshed,
    loading,
    downloading,
    onRefresh,
    onDownloadSnapshot,
    itemVariants,
    marketStatus,
    dataDate
}: LiveHeaderProps) {
    const isClosed = marketStatus === 'CLOSED';
    const isPreOpen = marketStatus === 'PRE_OPEN';
    
    // Format data date if available
    const formattedDataDate = dataDate ? new Date(dataDate).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric'
    }) : null;
    
    // Check if data is from a previous day (not today in IST)
    const isHistoricalData = dataDate ? (() => {
        const dataDateObj = new Date(dataDate);
        // Get today's date in IST
        const now = new Date();
        const istTime = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
        const todayIST = `${istTime.getFullYear()}-${String(istTime.getMonth() + 1).padStart(2, '0')}-${String(istTime.getDate()).padStart(2, '0')}`;
        // Get data date in IST (not UTC) for consistent comparison
        const dataDateIST = new Date(dataDateObj.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
        const dataDateStr = `${dataDateIST.getFullYear()}-${String(dataDateIST.getMonth() + 1).padStart(2, '0')}-${String(dataDateIST.getDate()).padStart(2, '0')}`;
        return dataDateStr !== todayIST;
    })() : false;

    return (
        <motion.div
            variants={itemVariants}
            initial={false}
            whileInView="visible"
            viewport={revealViewport}
            animate={downloading ? "visible" : undefined}
            data-motion-section
        >
            <div className="page-toolbar">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-3">
                        <h1 className="page-title">
                            <span className="gradient-text">
                                {isPreOpen
                                    ? 'Pre-Open Session'
                                    : isClosed 
                                        ? (isHistoricalData ? 'Last Trading Day' : 'Market Closed')
                                        : (marketOpen ? 'Market Live' : 'Market Today')}
                            </span>
                        </h1>
                    </div>
                    {isPreOpen && (
                        <div className="flex items-center gap-2 text-xs md:text-sm text-warning-light/80">
                            <span className="inline-block size-2 shrink-0 rounded-full bg-warning-text animate-pulse"></span>
                            <span>Indicative equilibrium prices from exchange call auction (9:00–9:15 AM IST)</span>
                        </div>
                    )}
                    {isClosed && formattedDataDate && (
                        <div className="flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
                             <CalendarDays className="w-3 h-3 text-dim" />
                             <span>{formattedDataDate}</span>
                        </div>
                    )}
                </div>

                <div className={`${downloading ? "hidden md:flex" : "flex"} items-center gap-2 bg-muted/40 backdrop-blur-md border border-border-subtle rounded-2xl p-1.5 shadow-lg`}>
                    {/* Last Updated - Desktop only */}
                    <div className={`hidden md:flex items-center gap-2 px-3 py-1.5 ${downloading ? '' : 'border-r border-border-subtle mr-1'}`}>
                        <div className={`w-1.5 h-1.5 rounded-full ${
                            isPreOpen
                                ? 'bg-warning-text animate-pulse shadow-[0_0_8px_color-mix(in_srgb,_var(--warning-text)_60%,_transparent)]'
                                : isClosed 
                                    ? 'bg-caution'
                                    : 'bg-success'
                        } ${marketOpen && !isClosed && !isPreOpen ? 'animate-pulse shadow-[0_0_8px_color-mix(in_srgb,_var(--success)_50%,_transparent)]' : ''}`}></div>
                        <p className="text-muted-foreground text-xs font-medium">
                            {lastRefreshed && (() => {
                                const rounded = new Date(lastRefreshed);
                                const seconds = rounded.getSeconds();
                                rounded.setSeconds(seconds < 15 ? 0 : seconds < 45 ? 30 : 0);
                                rounded.setMilliseconds(0);
                                return (
                                    <span className="flex items-center gap-1">
                                        Updated 
                                        <motion.span
                                            key={rounded.getTime()}
                                            initial={{ opacity: 0.2 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ duration: timings.metric }}
                                            className="text-subtle"
                                        >
                                            {rounded.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                                        </motion.span>
                                    </span>
                                );
                            })()}
                        </p>
                    </div>

                    {/* Action Buttons Group */}
                    <div className="snapshot-hide compact-controls flex items-center gap-1.5">
                        <IconButton
                            onPress={onRefresh}
                            isDisabled={loading}
                            className="bg-success/10 hover:bg-success/20 text-gain border border-transparent"
                            aria-label="Refresh market data"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        </IconButton>

                        <IconButton
                            id="snapshot-download-btn"
                            onPress={onDownloadSnapshot}
                            isDisabled={downloading}
                            className="bg-primary/10 hover:bg-primary/20 text-primary-text border border-transparent"
                            aria-label="Download snapshot"
                        >
                            {downloading ? (
                                <div className="w-4 h-4 border-2 border-primary-text/30 border-t-primary-text rounded-full animate-spin" />
                            ) : (
                                <Camera className="w-4 h-4" />
                            )}
                        </IconButton>
                    </div>
                </div>
            </div>
        </motion.div>
    );
});

export default LiveHeader;
