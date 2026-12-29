'use client';

import { memo } from 'react';
import { motion, type Variants } from 'motion/react';
import { CalendarDays } from 'lucide-react';
import { ActionGlyph } from '@/components/ui/Motion';
import { IconButton } from '@/components/ui/IconButton';
import { todayISTYmd } from '@/lib/tz';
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
    
    const sessionDate = dataDate ? new Date(dataDate) : null;
    const formattedDataDate = sessionDate?.toLocaleDateString('en-US', {
        timeZone: 'Asia/Kolkata', weekday: 'short', month: 'short', day: 'numeric',
    });
    const isHistoricalData = sessionDate && todayISTYmd(sessionDate) !== todayISTYmd();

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
                                            {rounded.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true })}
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
                            <ActionGlyph name="refresh" busy={loading} />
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
                                <ActionGlyph name="camera" />
                            )}
                        </IconButton>
                    </div>
                </div>
            </div>
        </motion.div>
    );
});

export default LiveHeader;
