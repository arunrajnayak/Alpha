'use client';

import { getNSEAdvanceDecline } from '@/app/actions/market-breadth';
import { memo, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import LiveValue from './LiveValue';
import { todayISTYmd } from '@/lib/tz';
import { LiveDashboardData } from '@/app/actions/live';
import type { Variants } from 'framer-motion';

interface LiveStatsCardsProps {
    data: LiveDashboardData;
    hasAnimatedInitial: boolean;
    setHasAnimatedInitial: (val: boolean) => void;
    downloading: boolean;
    privacyMode: boolean;
    itemVariants: Variants;
    containerVariants: Variants;
}

type Breadth = Pick<LiveDashboardData, 'advances' | 'declines'>;

function BreadthBar({ counts, downloading }: { counts: Breadth | null; downloading: boolean }) {
    const total = counts ? counts.advances + counts.declines : 0;
    return (
        <div className="space-y-1">
            <div className="flex justify-between font-semibold tabular-nums text-sm">
                <span className="text-gain" title="Advancing">↑ {counts ? <LiveValue value={counts.advances} format="count" downloading={downloading} /> : '—'}</span>
                <span className="text-loss" title="Declining">↓ {counts ? <LiveValue value={counts.declines} format="count" downloading={downloading} /> : '—'}</span>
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

function MarketCapRings({ counts, downloading }: {
    counts: LiveDashboardData['breadthByCategory'];
    downloading: boolean;
}) {
    const [active, setActive] = useState<string | null>(null);
    const rows = capTiers.map(tier => {
        const { advances, declines } = counts?.[tier] ?? { advances: 0, declines: 0 };
        return { tier, advances, declines, total: advances + declines };
    });

    return (
        <div className="flex flex-1 items-center justify-center gap-2 @min-[220px]:gap-4">
            <svg viewBox="0 0 100 100" className="w-[46%] max-w-[98px] min-w-0 shrink" fill="none"
                role="img" aria-label="Advances in green and declines in red. Large to nano cap, outer to inner.">
                {rows.map(({ tier, advances, total }, i) => {
                    const radius = 46 - i * 9;
                    return (
                        <g key={tier} transform="rotate(-90 50 50)" strokeWidth={7}
                            opacity={!active || active === tier ? 1 : 0.3}
                            onMouseEnter={() => setActive(tier)} onMouseLeave={() => setActive(null)}>
                            <circle cx={50} cy={50} r={radius} className={total ? 'stroke-loss' : 'stroke-muted'} />
                            <circle cx={50} cy={50} r={radius} pathLength={100} strokeDasharray="100 100"
                                strokeDashoffset={total ? 100 - (100 * advances / total) : 100}
                                className={`stroke-gain ${downloading ? '' : 'motion-safe:transition-[stroke-dashoffset] duration-500'}`} />
                        </g>
                    );
                })}
            </svg>
            <div className="grid grow max-w-32 gap-0.5 text-xs @min-[210px]:text-[13px] leading-[18px] tabular-nums">
                {rows.map(({ tier, advances, declines }) => (
                    <div key={tier} className="flex items-center justify-between gap-1"
                        onMouseEnter={() => setActive(tier)} onMouseLeave={() => setActive(null)}>
                        <span className={`capitalize ${active === tier ? 'text-foreground' : 'text-muted-foreground'}`}>{tier}</span>
                        <span className="font-semibold whitespace-nowrap">
                            <span className="text-gain">{advances}<span className="sr-only"> advancing</span></span>
                            <span className="mx-1 text-dim">/</span>
                            <span className="text-loss">{declines}<span className="sr-only"> declining</span></span>
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

type BreadthPoint = Breadth & { minute: number };

const BreadthTrend = memo(function BreadthTrend({ points }: { points: BreadthPoint[] }) {
    if (points.length < 2) return null;

    // Share the scale so the two lines cross exactly when advances equal declines.
    const values = points.flatMap(point => [point.advances, point.declines]);
    const high = Math.max(...values);
    const range = Math.max(high - Math.min(...values), 1);
    const line = (key: keyof Breadth) => points.map((point, i) =>
        `${300 * i / (points.length - 1)},${10 + 80 * (high - point[key]) / range}`
    ).join(' ');

    return (
        <svg aria-hidden="true" viewBox="0 0 300 100" preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 top-[30%] -z-10 h-[42%] w-full opacity-15 @min-[205px]:opacity-25"
            fill="none" strokeWidth={1.5} strokeLinejoin="round">
            <polyline points={line('advances')} stroke="var(--success)" vectorEffect="non-scaling-stroke" />
            <polyline points={line('declines')} stroke="var(--destructive)" vectorEffect="non-scaling-stroke" />
        </svg>
    );
});

function MarketSummary({ data, downloading }: Pick<LiveStatsCardsProps, 'data' | 'downloading'>) {
    const [breadth, setBreadth] = useState<Breadth | null>(null);
    const [points, setPoints] = useState<BreadthPoint[]>([]);
    const nifty = data.indices.find(index => index.name === 'Nifty 50' && index.currentPrice > 0);

    useEffect(() => {
        let cancelled = false;
        let pending = false;
        let needsHistory = true;
        async function refresh() {
            if (pending || document.hidden) return;
            pending = true;
            const result = await getNSEAdvanceDecline(needsHistory).catch(() => null);
            pending = false;
            if (cancelled || !result) return;
            needsHistory = false;
            const { counts, points: history, livePoint } = result;
            setBreadth(counts);
            setPoints(previous => {
                const series = history ?? previous;
                if (!livePoint) return series;
                const last = series.at(-1);
                // A new trading session must not extend the previous day's chart.
                if (last && todayISTYmd(new Date(last.minute * 60_000)) !== todayISTYmd(new Date(livePoint.minute * 60_000))) {
                    return [livePoint];
                }
                if (last?.minute === livePoint.minute) return [...series.slice(0, -1), livePoint];
                return [...series, livePoint];
            });
        }

        function onVisibilityChange() {
            needsHistory = true;
            refresh();
        }
        refresh();
        const active = data.marketStatus === 'OPEN' || data.marketStatus === 'PRE_OPEN';
        const timer = active ? setInterval(refresh, 10_000) : undefined;
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            cancelled = true;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [data.marketStatus]);

    return (
        <>
            <BreadthTrend points={points} />
            <div>
                <p className="text-[13px] font-medium uppercase tracking-wide text-muted-foreground">Nifty 50</p>
                <div className="flex flex-wrap items-baseline justify-between gap-x-1 text-xl font-bold tabular-nums">
                    <span>{nifty ? <LiveValue value={nifty.currentPrice} format="index" downloading={downloading} /> : '—'}</span>
                    {nifty && (
                        <span className={`text-sm ${nifty.percentChange >= 0 ? 'text-gain' : 'text-loss'}`}>
                            <LiveValue value={nifty.percentChange} format="percent" downloading={downloading} />
                        </span>
                    )}
                </div>
            </div>
            <div>
                <p className="text-[13px] font-medium uppercase tracking-wide text-muted-foreground">NSE A/D</p>
                <BreadthBar counts={breadth} downloading={downloading} />
            </div>
        </>
    );
}

const LiveStatsCards = memo(function LiveStatsCards({
    data,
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
                <div className="relative z-10 p-3 @min-[220px]:p-4 h-full flex flex-col justify-between">
                    <p className="text-[13px] font-medium text-brand-highlight-light/60 uppercase tracking-wide">Total Equity</p>
                    <h2 className="metric-value bg-gradient-to-r from-brand-highlight-light via-chart-8-200 to-highlight bg-clip-text text-transparent">
                        {privacyMode ? '****' : (
                            <LiveValue value={data.totalEquity} format="equity" downloading={downloading}
                                fromZero={!hasAnimatedInitial} onEnd={hasAnimatedInitial ? undefined : () => setHasAnimatedInitial(true)} />
                        )}
                    </h2>
                </div>
            </motion.div>

            {/* Day P&L Card */}
            <motion.div variants={itemVariants} data-motion-section className={`@container relative overflow-hidden rounded-xl border shadow-xl ${isPositive ? 'border-success/30 bg-gradient-to-br from-card-alt via-success-deep/40 to-card-alt' : 'border-destructive/30 bg-gradient-to-br from-card-alt via-destructive-deep/40 to-card-alt'}`}>
                <div className="absolute inset-0 opacity-40" style={{ background: isPositive ? 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--success) 20%, transparent) 50%, transparent 100%)' : 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--destructive) 20%, transparent) 50%, transparent 100%)', animation: 'metricShimmer 3s ease-in-out infinite' }} />
                <div className="relative z-10 p-3 @min-[220px]:p-4 h-full flex flex-col justify-between">
                    <div className="flex flex-wrap items-start justify-between gap-1">
                        <p className={`text-[13px] font-medium uppercase tracking-wide ${isPositive ? 'text-success-light/60' : 'text-destructive-light/60'}`}>
                            {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open P&L' : "Today's P&L"}
                        </p>
                        <span className={`px-2.5 py-1 rounded-full whitespace-nowrap text-[21px] font-bold ${isPositive ? 'bg-success/20 text-success-light' : 'bg-destructive/20 text-destructive-light'}`}>
                            <LiveValue value={data.dayGainPercent} format="change" downloading={downloading} />
                        </span>
                    </div>
                    <h2 className={`metric-value whitespace-nowrap ${isPositive ? 'text-gain' : 'text-loss'}`}>
                        {privacyMode ? '****' : (
                            <LiveValue value={data.dayGain} format="pnl" downloading={downloading}
                                fromZero={!hasAnimatedInitial} onEnd={hasAnimatedInitial ? undefined : () => setHasAnimatedInitial(true)} />
                        )}
                    </h2>
                </div>
            </motion.div>

            <motion.div variants={itemVariants} data-motion-section className="@container relative isolate flex flex-col justify-between overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-card-alt to-primary/10 p-3">
                <MarketSummary data={data} downloading={downloading} />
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
                <p className="relative px-3 pt-2 text-xs @min-[200px]:text-[13px] font-medium text-foreground/80 uppercase tracking-wide drop-shadow-md">Portfolio Breadth</p>
                {(['advances', 'declines'] as const).map(key => {
                    const advancing = key === 'advances';
                    return (
                        <div key={key} className={`absolute drop-shadow-md ${advancing ? 'bottom-2 left-3 text-foreground' : 'top-10 right-3 text-right text-caution-100'}`}>
                            <div className="text-[29px] font-bold leading-none">
                                <LiveValue value={data[key]} format="count" downloading={downloading} fromZero={!hasAnimatedInitial} />
                            </div>
                            <p className="text-[13px] font-semibold">{advancing ? 'Advancing' : 'Declining'}</p>
                        </div>
                    );
                })}
            </motion.div>

            {/* Breadth by MCap Card */}
            <motion.div variants={itemVariants} data-motion-section className="@container relative overflow-hidden rounded-xl border border-accent/50 shadow-xl bg-gradient-to-br from-card-alt via-muted/50 to-card-alt">
                <div className="relative z-10 p-3 h-full flex flex-col">
                    <p className="text-xs @min-[210px]:text-[13px] font-medium text-muted-foreground uppercase tracking-wide mb-1">Breadth by MCap</p>
                    <MarketCapRings counts={data.breadthByCategory} downloading={downloading} />
                </div>
            </motion.div>
        </motion.div>
    );
});

export default LiveStatsCards;
