'use client';

import { getNSEAdvanceDecline } from '@/app/actions/market-breadth';
import { memo, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import CountUp from 'react-countup';
import { formatNumber } from '@/lib/format';
import { LiveDashboardData } from '@/app/actions/live';
import type { Variants } from 'framer-motion';

interface LiveStatsCardsProps {
    data: LiveDashboardData;
    prevData: LiveDashboardData | null;
    hasAnimatedInitial: boolean;
    setHasAnimatedInitial: (val: boolean) => void;
    downloading: boolean;
    privacyMode: boolean;
    itemVariants: Variants;
    containerVariants: Variants;
}

type Breadth = Pick<LiveDashboardData, 'advances' | 'declines'>;

function BreadthBar({ counts }: { counts: Breadth | null }) {
    const total = counts ? counts.advances + counts.declines : 0;
    return (
        <div className="space-y-1">
            <div className="flex justify-between font-semibold tabular-nums text-xs">
                <span className="text-gain" title="Advancing">↑ {counts ? formatNumber(counts.advances, 0, 0) : '—'}</span>
                <span className="text-loss" title="Declining">↓ {counts ? formatNumber(counts.declines, 0, 0) : '—'}</span>
            </div>
            <div className={`h-1.5 overflow-hidden rounded-full ${total ? 'bg-loss' : 'bg-muted'}`}>
                {counts && total > 0 && (
                    <div className="h-full bg-gain transition-[width]" style={{ width: `${100 * counts.advances / total}%` }} />
                )}
            </div>
        </div>
    );
}

const capTiers = ['large', 'mid', 'small', 'micro', 'nano'] as const;

function MarketCapButterfly({ counts, downloading }: {
    counts: LiveDashboardData['breadthByCategory'];
    downloading: boolean;
}) {
    const rows = capTiers.map(tier => ({
        tier,
        advances: counts?.[tier]?.advances ?? 0,
        declines: counts?.[tier]?.declines ?? 0,
    }));
    // Both halves use the same scale so a single stock has the same width in every tier.
    const maxCount = Math.max(1, ...rows.flatMap(row => [row.advances, row.declines]));
    const transition = downloading ? '' : 'motion-safe:transition-transform motion-safe:duration-500';

    return (
        <div className="grid flex-1 grid-rows-5 text-[11px] leading-3 tabular-nums">
            {rows.map(({ tier, advances, declines }) => (
                <div key={tier} className="grid grid-cols-[2rem_1rem_1fr_1rem] items-center gap-1"
                    title={`${tier} cap: ${advances} advancing, ${declines} declining`}>
                    <span className="capitalize text-muted-foreground">{tier}</span>
                    <span className="text-right font-semibold text-gain">{advances}<span className="sr-only"> advancing</span></span>
                    <div aria-hidden="true" className="grid h-full grid-cols-[1fr_1px_1fr] items-center">
                        <div className={`h-2 origin-right rounded-l-sm bg-gain ${transition}`}
                            style={{ transform: `scaleX(${advances / maxCount})` }} />
                        <div className="h-full bg-muted-foreground/60" />
                        <div className={`h-2 origin-left rounded-r-sm bg-loss ${transition}`}
                            style={{ transform: `scaleX(${declines / maxCount})` }} />
                    </div>
                    <span className="font-semibold text-loss">{declines}<span className="sr-only"> declining</span></span>
                </div>
            ))}
        </div>
    );
}

function MarketSummary({ data }: { data: LiveDashboardData }) {
    const [breadth, setBreadth] = useState<Breadth | null>(null);
    const nifty = data.indices.find(index => index.name === 'Nifty 50' && index.currentPrice > 0);

    useEffect(() => {
        let cancelled = false;
        let pending = false;
        async function refresh() {
            if (pending || document.hidden) return;
            pending = true;
            const counts = await getNSEAdvanceDecline().catch(() => null);
            if (!cancelled) setBreadth(counts);
            pending = false;
        }

        refresh();
        const active = data.marketStatus === 'OPEN' || data.marketStatus === 'PRE_OPEN';
        const timer = active ? setInterval(refresh, 10_000) : undefined;
        document.addEventListener('visibilitychange', refresh);
        return () => {
            cancelled = true;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [data.marketStatus]);

    return (
        <>
            <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Nifty 50</p>
                <div className="flex flex-wrap items-baseline justify-between gap-x-1 font-bold tabular-nums">
                    <span>{nifty ? formatNumber(nifty.currentPrice, 2, 2) : '—'}</span>
                    {nifty && (
                        <span className={`text-xs ${nifty.percentChange >= 0 ? 'text-gain' : 'text-loss'}`}>
                            {nifty.percentChange > 0 ? '+' : ''}{nifty.percentChange.toFixed(2)}%
                        </span>
                    )}
                </div>
            </div>
            <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">NSE A/D</p>
                <BreadthBar counts={breadth} />
            </div>
        </>
    );
}

const LiveStatsCards = memo(function LiveStatsCards({
    data,
    prevData,
    hasAnimatedInitial,
    setHasAnimatedInitial,
    downloading,
    privacyMode,
    itemVariants,
    containerVariants
}: LiveStatsCardsProps) {
    const isPositive = data.dayGain >= 0;
    const advPct = 100 * data.advances / (data.advances + data.declines || 1);

    return (
        <motion.div
            className="live-metrics"
            variants={containerVariants}
            initial={false}
            whileInView="visible"
            viewport={{ once: true, amount: 0.1, margin: "0px 0px -40px 0px" }}
            animate={downloading ? "visible" : undefined}
            data-motion-section
        >
            {/* Total Equity Card */}
            <motion.div variants={itemVariants} data-motion-section className="@container relative overflow-hidden rounded-xl border border-brand-highlight/20 shadow-xl bg-gradient-to-br from-card-alt via-brand-highlight-dark/40 to-card-alt">
                <div className="absolute inset-0 opacity-30" style={{ background: 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent-violet) 15%, transparent) 50%, transparent 100%)', animation: 'metricShimmer 3s ease-in-out infinite' }} />
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-brand-highlight/20 rounded-full blur-3xl" />
                <div className="relative z-10 p-3 h-full flex flex-col justify-between">
                    <p className="text-[11px] font-medium text-brand-highlight-light/60 uppercase tracking-wide">Total Equity</p>
                    <h2 className="metric-value bg-gradient-to-r from-brand-highlight-light via-chart-8-200 to-highlight bg-clip-text text-transparent">
                        {privacyMode ? '****' : (
                            <>₹<CountUp 
                                start={hasAnimatedInitial ? (prevData?.totalEquity ?? data.totalEquity) : 0}
                                end={data.totalEquity} 
                                duration={downloading ? 0 : (!hasAnimatedInitial || (prevData && prevData.totalEquity !== data.totalEquity) ? 1.5 : 0)} 
                                formattingFn={(Val) => formatNumber(Val, 0, 0)} 
                                preserveValue 
                                onEnd={() => !hasAnimatedInitial && setHasAnimatedInitial(true)}
                            /></>
                        )}
                    </h2>
                </div>
            </motion.div>

            {/* Day P&L Card */}
            <motion.div variants={itemVariants} data-motion-section className={`@container relative overflow-hidden rounded-xl border shadow-xl ${isPositive ? 'border-success/30 bg-gradient-to-br from-card-alt via-success-deep/40 to-card-alt' : 'border-destructive/30 bg-gradient-to-br from-card-alt via-destructive-deep/40 to-card-alt'}`}>
                <div className="absolute inset-0 opacity-40" style={{ background: isPositive ? 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--success) 20%, transparent) 50%, transparent 100%)' : 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--destructive) 20%, transparent) 50%, transparent 100%)', animation: 'metricShimmer 3s ease-in-out infinite' }} />
                <div className="relative z-10 p-3 h-full flex flex-col justify-between">
                    <div className="flex flex-wrap items-start justify-between gap-1">
                        <p className={`text-[11px] font-medium uppercase tracking-wide ${isPositive ? 'text-success-light/60' : 'text-destructive-light/60'}`}>
                            {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open P&L' : "Today's P&L"}
                        </p>
                        <span className={`px-2.5 py-1 rounded-full whitespace-nowrap text-lg font-bold ${isPositive ? 'bg-success/20 text-success-light' : 'bg-destructive/20 text-destructive-light'}`}>
                            {isPositive ? '↑' : '↓'} {Math.abs(data.dayGainPercent).toFixed(2)}%
                        </span>
                    </div>
                    <h2 className={`metric-value whitespace-nowrap ${isPositive ? 'text-gain' : 'text-loss'}`}>
                        {privacyMode ? '****' : (
                            <>{isPositive ? '+' : '-'}₹<CountUp 
                                start={hasAnimatedInitial ? Math.abs(prevData?.dayGain ?? data.dayGain) : 0}
                                end={Math.abs(data.dayGain)} 
                                duration={downloading ? 0 : (!hasAnimatedInitial || (prevData && prevData.dayGain !== data.dayGain) ? 1.5 : 0)} 
                                formattingFn={(Val) => formatNumber(Val, 0, 0)} 
                                preserveValue 
                                onEnd={() => !hasAnimatedInitial && setHasAnimatedInitial(true)}
                            /></>
                        )}
                    </h2>
                </div>
            </motion.div>

            <motion.div variants={itemVariants} data-motion-section className="flex flex-col justify-between rounded-xl border border-primary/20 bg-gradient-to-br from-card-alt to-primary/10 p-3">
                <MarketSummary data={data} />
            </motion.div>

            <motion.div variants={itemVariants} data-motion-section className="@container relative rounded-xl border border-border shadow-xl overflow-hidden bg-gradient-to-b from-destructive-dark/80 to-destructive-deep/60">
                <div className="absolute inset-0 opacity-30 z-20" style={{ background: 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--success) 15%, transparent) 50%, transparent 100%)', animation: 'metricShimmer 3s ease-in-out infinite' }} />
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-success/20 rounded-full blur-3xl z-0" />
                <motion.div
                    className="absolute bottom-0 left-0 right-0"
                    initial={{ height: 0 }}
                    animate={{ height: `${advPct}%` }}
                    transition={{ duration: downloading ? 0 : 1.2, ease: "easeOut" }}
                >
                    <svg className="absolute -top-3 left-0 w-[200%] h-6" viewBox="0 0 1200 30" preserveAspectRatio="none" style={{ animation: 'metricWave 3s ease-in-out infinite' }}>
                        <path d="M0,15 C150,30 350,0 600,15 C850,30 1050,0 1200,15 L1200,30 L0,30 Z" fill="url(#liquidGradient)" />
                        <defs><linearGradient id="liquidGradient" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stopColor="color-mix(in srgb, var(--gain) 90%, transparent)" /><stop offset="100%" stopColor="color-mix(in srgb, var(--success) 95%, transparent)" /></linearGradient></defs>
                    </svg>
                    <div className="absolute top-3 left-0 right-0 bottom-0 bg-gradient-to-b from-gain/90 via-success/95 to-success-strong" />
                </motion.div>
                <p className="relative px-3 pt-2 text-[11px] font-medium text-foreground/80 uppercase tracking-wide drop-shadow-md">Portfolio Breadth</p>
                {(['advances', 'declines'] as const).map(key => {
                    const advancing = key === 'advances';
                    return (
                        <div key={key} className={`absolute drop-shadow-md ${advancing ? 'bottom-2 left-3 text-foreground' : 'top-7 right-3 text-right text-caution-100'}`}>
                            <div className="text-2xl font-bold leading-none">
                                <CountUp
                                    start={hasAnimatedInitial ? (prevData?.[key] ?? data[key]) : 0}
                                    end={data[key]}
                                    duration={downloading ? 0 : 1.2}
                                    preserveValue
                                />
                            </div>
                            <p className="text-[11px] font-semibold">{advancing ? 'Advancing' : 'Declining'}</p>
                        </div>
                    );
                })}
            </motion.div>

            {/* Breadth by MCap Card */}
            <motion.div variants={itemVariants} data-motion-section className="@container relative overflow-hidden rounded-xl border border-accent/50 shadow-xl bg-gradient-to-br from-card-alt via-muted/50 to-card-alt">
                <div className="relative z-10 p-3 h-full flex flex-col">
                    <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1">Breadth by MCap</p>
                    <MarketCapButterfly counts={data.breadthByCategory} downloading={downloading} />
                </div>
            </motion.div>
        </motion.div>
    );
});

export default LiveStatsCards;
