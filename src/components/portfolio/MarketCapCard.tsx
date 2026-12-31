'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChartPie, faClockRotateLeft } from '@fortawesome/free-solid-svg-icons';
import AnimatedNumber from '../ui/AnimatedNumber';
import AnimatedBar from '../ui/AnimatedBar';

interface MarketCapCardProps {
    largeCapPercent: number;
    midCapPercent: number;
    smallCapPercent: number;
    microCapPercent: number;
    nanoCapPercent?: number;
    onHistoryClick?: () => void;
}

export default function MarketCapCard({
    largeCapPercent,
    midCapPercent,
    smallCapPercent,
    microCapPercent,
    nanoCapPercent = 0,
    onHistoryClick,
}: MarketCapCardProps) {
    const formatPercent = (val: number) => `${val.toFixed(1)}%`;

    return (
        <div className="@container glass-card p-3 sm:p-4 animate-fade-in-up stagger-8 h-full flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center shrink-0">
                        <FontAwesomeIcon icon={faChartPie} className="text-brand-secondary-text text-sm" />
                    </div>
                    <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">Market Cap Allocation</span>
                </div>
                {onHistoryClick && (
                    <button
                        type="button"
                        onClick={onHistoryClick}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-glass-fill hover:bg-glass-hover border border-border-subtle text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <FontAwesomeIcon icon={faClockRotateLeft} className="text-[10px]" aria-hidden="true" />
                        History
                    </button>
                )}
            </div>
            
            {/* Content Wrapper for Vertical Centering */}
            <div className="flex-1 flex flex-col justify-center">
                {/* Stacked Bar Chart */}
                <div className="h-3 rounded-full overflow-hidden flex mb-2.5 bg-popover/50 w-full">
                    {largeCapPercent > 0 && (
                        <AnimatedBar 
                            targetWidth={largeCapPercent}
                            className="h-full bg-gradient-to-r from-info to-info-text"
                            title={`Large: ${formatPercent(largeCapPercent)}`}
                            duration={1200}
                            delay={200}
                        />
                    )}
                    {midCapPercent > 0 && (
                        <AnimatedBar 
                            targetWidth={midCapPercent}
                            className="h-full bg-gradient-to-r from-brand-highlight to-brand-highlight-text"
                            title={`Mid: ${formatPercent(midCapPercent)}`}
                            duration={1200}
                            delay={400}
                        />
                    )}
                    {smallCapPercent > 0 && (
                        <AnimatedBar 
                            targetWidth={smallCapPercent}
                            className="h-full bg-gradient-to-r from-chart-9 to-chart-9-text"
                            title={`Small: ${formatPercent(smallCapPercent)}`}
                            duration={1200}
                            delay={600}
                        />
                    )}
                    {microCapPercent > 0 && (
                        <AnimatedBar 
                            targetWidth={microCapPercent}
                            className="h-full bg-gradient-to-r from-chart-10 to-chart-10-text"
                            title={`Micro: ${formatPercent(microCapPercent)}`}
                            duration={1200}
                            delay={800}
                        />
                    )}
                    {nanoCapPercent > 0 && (
                        <AnimatedBar 
                            targetWidth={nanoCapPercent}
                            className="h-full bg-gradient-to-r from-nano to-nano-highlight"
                            title={`Nano: ${formatPercent(nanoCapPercent)}`}
                            duration={1200}
                            delay={1000}
                        />
                    )}
                </div>

                {/* Legend - Responsive Grid */}
                <div className="flex flex-wrap justify-center gap-y-2 px-1 [&>div]:w-1/3 @min-[380px]:[&>div]:w-1/5">
                    <div className="text-center">
                        <div className="flex items-center gap-1 justify-center mb-0.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-info-text"></div>
                            <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                                <AnimatedNumber value={largeCapPercent} suffix="%" decimals={1} duration={1400} />
                            </span>
                        </div>
                        <div className="text-[10px] font-medium text-dim uppercase tracking-wider">Large Cap</div>
                    </div>
                    <div className="text-center">
                        <div className="flex items-center gap-1 justify-center mb-0.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-brand-highlight-text"></div>
                            <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                                <AnimatedNumber value={midCapPercent} suffix="%" decimals={1} duration={1400} />
                            </span>
                        </div>
                        <div className="text-[10px] font-medium text-dim uppercase tracking-wider">Mid Cap</div>
                    </div>
                    <div className="text-center">
                        <div className="flex items-center gap-1 justify-center mb-0.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-chart-9-text"></div>
                            <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                                <AnimatedNumber value={smallCapPercent} suffix="%" decimals={1} duration={1400} />
                            </span>
                        </div>
                        <div className="text-[10px] font-medium text-dim uppercase tracking-wider">Small Cap</div>
                    </div>
                    <div className="text-center">
                        <div className="flex items-center gap-1 justify-center mb-0.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-chart-10-text"></div>
                            <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                                <AnimatedNumber value={microCapPercent} suffix="%" decimals={1} duration={1400} />
                            </span>
                        </div>
                        <div className="text-[10px] font-medium text-dim uppercase tracking-wider">Micro Cap</div>
                    </div>
                    <div className="text-center">
                        <div className="flex items-center gap-1 justify-center mb-0.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-nano"></div>
                            <span className="text-sm sm:text-base font-bold text-foreground tabular-nums">
                                <AnimatedNumber value={nanoCapPercent} suffix="%" decimals={1} duration={1400} />
                            </span>
                        </div>
                        <div className="text-[10px] font-medium text-dim uppercase tracking-wider">Nano Cap</div>
                    </div>
                </div>
            </div>
        </div>
    );
}
