'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBullseye, faChartLine, faClock, faPercent } from '@fortawesome/free-solid-svg-icons';
import AnimatedNumber from '../ui/AnimatedNumber';
import AnimatedBar from '../ui/AnimatedBar';

interface PortfolioStatsCardsProps {
    winPercent: number;
    lossPercent: number;
    avgHoldingPeriod: number;
    avgWinnerGain: number;
    avgLoserLoss: number;
    onWinLossClick?: () => void;
    onAvgHoldingClick?: () => void;
}

export function WinLossCard({
    winPercent,
    lossPercent,
    onClick,
}: {
    winPercent: number;
    lossPercent: number;
    onClick?: () => void;
}) {
    const content = (
        <>
            <div className="flex items-center justify-between gap-1.5 mb-2 w-full">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <div className="size-7 shrink-0 sm:size-8 rounded-lg bg-gradient-to-br from-success/20 to-destructive/5 flex items-center justify-center">
                        <FontAwesomeIcon icon={faBullseye} className="text-gain text-sm" />
                    </div>
                    <span className="text-[10px] sm:text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">Win / Loss Ratio</span>
                </div>
                {onClick && (
                    <FontAwesomeIcon
                        icon={faChartLine}
                        className="text-xs text-dim group-hover:text-gain transition-colors shrink-0"
                        aria-hidden="true"
                    />
                )}
            </div>
            <div className="flex-1 flex flex-col justify-center w-full">
                <div className="flex justify-between text-xs mb-1.5 font-semibold tabular-nums">
                    <span className="text-gain">
                        <AnimatedNumber value={winPercent} suffix="%" decimals={1} />
                    </span>
                    <span className="text-loss">
                        <AnimatedNumber value={lossPercent} suffix="%" decimals={1} />
                    </span>
                </div>
                <div className="h-3 bg-line/50 rounded-full overflow-hidden flex">
                    <AnimatedBar 
                        targetWidth={winPercent}
                        className="h-full bg-gradient-to-r from-success to-gain"
                        duration={1000}
                        delay={300}
                    />
                    <AnimatedBar 
                        targetWidth={lossPercent}
                        className="h-full bg-gradient-to-r from-loss to-destructive"
                        duration={1000}
                        delay={500}
                    />
                </div>
                <div className="flex justify-between text-[11px] text-dim mt-1.5 font-medium">
                    <span>Winners</span>
                    <span>Losers</span>
                </div>
            </div>
        </>
    );

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                aria-label="View Win / Loss Ratio history chart"
                className="group glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-7 h-full w-full flex flex-col justify-between text-left transition-colors hover:border-highlight/20 hover:bg-glass-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                {content}
            </button>
        );
    }

    return (
        <div className="glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-7 h-full flex flex-col justify-between">
            {content}
        </div>
    );
}

export function AvgHoldingCard({
    avgHoldingPeriod,
    onClick,
}: {
    avgHoldingPeriod: number;
    onClick?: () => void;
}) {
    const content = (
        <>
            <div className="flex items-center justify-between gap-1.5 mb-2 w-full">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <div className="size-7 shrink-0 sm:size-8 rounded-lg bg-gradient-to-br from-warning/20 to-warning/5 flex items-center justify-center">
                        <FontAwesomeIcon icon={faClock} className="text-warning-text text-sm" />
                    </div>
                    <span className="text-[10px] sm:text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">Avg. Holding</span>
                </div>
                {onClick && (
                    <FontAwesomeIcon
                        icon={faChartLine}
                        className="text-xs text-dim group-hover:text-warning-text transition-colors shrink-0"
                        aria-hidden="true"
                    />
                )}
            </div>
            <div className="flex-1 flex flex-col justify-center w-full">
                <div className="text-lg sm:text-2xl font-bold text-warning-text tabular-nums mb-0.5">
                    <AnimatedNumber value={avgHoldingPeriod} suffix=" days" decimals={0} />
                </div>
                <div className="text-[11px] sm:text-xs text-dim font-medium">per closed trade</div>
            </div>
        </>
    );

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                aria-label="View Avg. Holding history chart"
                className="group glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-6 h-full w-full flex flex-col text-left transition-colors hover:border-highlight/20 hover:bg-glass-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                {content}
            </button>
        );
    }

    return (
        <div className="glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-6 h-full flex flex-col">
            {content}
        </div>
    );
}

export function AvgGainLossCard({
    avgWinnerGain,
    avgLoserLoss,
    onClick,
}: {
    avgWinnerGain: number;
    avgLoserLoss: number;
    onClick?: () => void;
}) {
    const content = (
        <>
            <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-2 w-full">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <div className="size-7 shrink-0 sm:size-8 rounded-lg bg-gradient-to-br from-positive/20 to-negative/5 flex items-center justify-center">
                        <FontAwesomeIcon icon={faPercent} className="text-positive-text text-sm" />
                    </div>
                    <span className="text-[10px] sm:text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">Avg. Gain / Loss</span>
                </div>
                {onClick && (
                    <FontAwesomeIcon
                        icon={faChartLine}
                        className="text-xs text-dim group-hover:text-positive-text transition-colors shrink-0"
                        aria-hidden="true"
                    />
                )}
            </div>
            <div className="flex-1 flex flex-col justify-center space-y-2.5 w-full">
                <div className="flex items-center gap-3">
                    <div className="w-16 text-right">
                        <span className="text-positive-text font-bold text-base tabular-nums">
                            +<AnimatedNumber value={avgWinnerGain} suffix="%" decimals={1} />
                        </span>
                    </div>
                    <div className="flex-1 h-2.5 bg-line/50 rounded-full overflow-hidden">
                        <AnimatedBar 
                            targetWidth={Math.min(avgWinnerGain, 100)}
                            className="h-full bg-gradient-to-r from-positive to-positive-text rounded-full"
                            duration={1200}
                            delay={400}
                        />
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <div className="w-16 text-right">
                        <span className="text-negative-text font-bold text-base tabular-nums">
                            <AnimatedNumber value={avgLoserLoss} suffix="%" decimals={1} />
                        </span>
                    </div>
                    <div className="flex-1 h-2.5 bg-line/50 rounded-full overflow-hidden">
                        <AnimatedBar 
                            targetWidth={Math.min(Math.abs(avgLoserLoss), 100)}
                            className="h-full bg-gradient-to-r from-negative to-negative-text rounded-full"
                            duration={1200}
                            delay={600}
                        />
                    </div>
                </div>
            </div>
        </>
    );

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                aria-label="View Avg. Gain / Loss history chart"
                className="group glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-10 h-full w-full flex flex-col text-left transition-colors hover:border-highlight/20 hover:bg-glass-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                {content}
            </button>
        );
    }

    return (
        <div className="glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-10 h-full flex flex-col">
            {content}
        </div>
    );
}

export default function PortfolioStatsCards({
    winPercent,
    lossPercent,
    avgHoldingPeriod,
    avgWinnerGain,
    avgLoserLoss
}: PortfolioStatsCardsProps) {
    return (
        <>
            <div className="col-span-1 md:col-span-2 h-full">
                <WinLossCard winPercent={winPercent} lossPercent={lossPercent} />
            </div>
            <div className="col-span-1 h-full">
                <AvgHoldingCard avgHoldingPeriod={avgHoldingPeriod} />
            </div>
            <div className="col-span-1 md:col-span-2 h-full">
                <AvgGainLossCard avgWinnerGain={avgWinnerGain} avgLoserLoss={avgLoserLoss} />
            </div>
        </>
    );
}

