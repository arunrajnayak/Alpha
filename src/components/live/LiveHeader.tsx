'use client';

import { memo } from 'react';
import { motion } from 'motion/react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCamera, faRotateRight, faCalendar } from '@fortawesome/free-solid-svg-icons';

import type { Variants } from 'motion/react';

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
            initial={downloading ? false : "hidden"}
            whileInView="visible"
            viewport={{ once: true, amount: 0.1, margin: "0px 0px -40px 0px" }}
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
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {lastRefreshed && (
                        <div className="flex items-center gap-2">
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
                                                transition={{ duration: 0.18 }}
                                                className="text-subtle"
                                            >
                                                {rounded.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                                            </motion.span>
                                        </span>
                                    );
                                })()}
                            </p>
                        </div>
                        )}
                        {isPreOpen && (
                            <div className="flex items-center gap-2 text-xs md:text-sm text-warning-light/80">
                                <span className="inline-block size-2 shrink-0 rounded-full bg-warning-text animate-pulse"></span>
                                <span><span title="Indicative equilibrium prices from exchange call auction (9:00–9:15 AM IST)">Indicative prices</span></span>
                            </div>
                        )}
                        {isClosed && formattedDataDate && (
                            <div className="flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
                                 <FontAwesomeIcon icon={faCalendar} className="w-3 h-3 text-dim" />
                                 <span>{formattedDataDate}</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className={`${downloading ? "hidden" : "flex"} items-center gap-2 bg-muted/40 backdrop-blur-md border border-border-subtle rounded-xl p-1 shadow-lg`}>
                    {/* Action Buttons Group */}
                    <div className="snapshot-hide compact-controls flex items-center gap-1.5">
                        <button
                            onClick={onRefresh}
                            disabled={loading}
                            className="alpha-icon flex items-center justify-center rounded-lg bg-success/10 hover:bg-success/20 text-gain border border-transparent transition-all cursor-pointer disabled:opacity-50"
                            aria-label="Refresh market data"
                        >
                            <FontAwesomeIcon icon={faRotateRight} className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        </button>

                        <button
                            id="snapshot-download-btn"
                            onClick={onDownloadSnapshot}
                            disabled={downloading}
                            className="alpha-icon flex items-center justify-center rounded-lg bg-primary/10 hover:bg-primary/20 text-primary-text border border-transparent transition-all disabled:opacity-50 cursor-pointer"
                            aria-label="Download snapshot"
                        >
                            {downloading ? (
                                <div className="w-4 h-4 border-2 border-primary-text/30 border-t-primary-text rounded-full animate-spin" />
                            ) : (
                                <FontAwesomeIcon icon={faCamera} className="w-4 h-4" />
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </motion.div>
    );
});

export default LiveHeader;
