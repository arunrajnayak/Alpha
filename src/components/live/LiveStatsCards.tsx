'use client';

import { MetricSlots } from './LiveLayout';
import { timings, revealViewport } from '@/lib/ui-motion';

import { getIntradayMarketBreadth, getNSEAdvanceDecline, type IntradayBreadthPoint } from '@/app/actions/market-breadth';
import { colors } from '@/lib/designTokens';
import { memo, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import LiveValue from './LiveValue';
import { LiveDashboardData } from '@/app/actions/live';
import type { Variants } from 'motion/react';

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

function AdRatioSparkline({ points, latestRatio }: { points: IntradayBreadthPoint[]; latestRatio: number | null }) {
    if (points.length < 3) return null;

    // Raw ratios; lightly smooth (3-pt moving average) to remove 1-tick opening noise
    const raw = points.map(p => (p.declines > 0 ? p.advances / p.declines : p.adRatio));
    // Trim extreme opening spike if the first few points are wildly above the rest
    const sorted = [...raw].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? sorted[sorted.length - 1];
    const p05 = sorted[Math.floor(sorted.length * 0.05)] ?? sorted[0];
    const clamped = raw.map(v => Math.min(Math.max(v, p05 * 0.85), p95 * 1.15));
    const smoothed = clamped.map((v, i) => {
        const start = Math.max(0, i - 1);
        const end = Math.min(clamped.length - 1, i + 1);
        let sum = 0;
        let count = 0;
        for (let j = start; j <= end; j++) {
            sum += clamped[j];
            count++;
        }
        return sum / count;
    });

    const minVal = Math.min(...smoothed);
    const maxVal = Math.max(...smoothed);
    const pad = (maxVal - minVal) * 0.14 || 0.05;
    const lo = minVal - pad;
    const hi = maxVal + pad;
    const span = hi - lo || 1;

    const w = 220;
    const h = 32;
    const toX = (i: number) => (i / (smoothed.length - 1)) * w;
    const toY = (v: number) => h - 2 - ((v - lo) / span) * (h - 4);

    // Smooth quadratic path
    const coords = smoothed.map((v, i) => [toX(i), toY(v)] as const);
    let lineD = `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
        const [px, py] = coords[i - 1];
        const [cx, cy] = coords[i];
        const mx = ((px + cx) / 2).toFixed(1);
        const my = ((py + cy) / 2).toFixed(1);
        lineD += ` Q ${px.toFixed(1)} ${py.toFixed(1)}, ${mx} ${my}`;
    }
    const last = coords[coords.length - 1];
    lineD += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    const areaD = `${lineD} L ${w} ${h} L 0 ${h} Z`;

    const isBullish = (latestRatio ?? smoothed[smoothed.length - 1]) >= 1;
    const stroke = isBullish ? colors.gain : colors.loss;

    return (
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
            <defs>
                <linearGradient id="adRatioSparkFill" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
                    <stop offset="100%" stopColor={stroke} stopOpacity="0" />
                </linearGradient>
            </defs>
            <path d={areaD} fill="url(#adRatioSparkFill)" />
            <path
                d={lineD}
                fill="none"
                stroke={stroke}
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.75"
                vectorEffect="non-scaling-stroke"
            />
        </svg>
    );
}

function BreadthBar({
    counts,
    points,
    downloading,
}: {
    counts: Breadth | null;
    points: IntradayBreadthPoint[];
    downloading: boolean;
}) {
    const total = counts ? counts.advances + counts.declines : 0;
    const ratio = counts && counts.declines > 0 ? counts.advances / counts.declines : null;
    const advPct = total > 0 && counts ? (100 * counts.advances) / total : 0;
    const hasSparkline = points.length >= 3;

    return (
        <div className="space-y-1 border-t border-highlight/10 pt-1.5">
            {hasSparkline && (
                <div className="h-8 w-full">
                    <AdRatioSparkline points={points} latestRatio={ratio} />
                </div>
            )}
            <div className="space-y-1">
                <div className="grid grid-cols-3 items-baseline font-semibold leading-tight tabular-nums text-xs @min-[210px]:text-[13px]">
                    <span className="text-left text-gain" title="Advancing">
                        ↑ {counts ? <LiveValue value={counts.advances} format="count" downloading={downloading} /> : '—'}
                    </span>
                    <span
                        className={`text-center text-[11px] font-bold ${ratio !== null ? (ratio >= 1 ? 'text-gain' : 'text-loss') : 'text-muted-foreground'}`}
                        title="NSE A/D ratio"
                        aria-label={ratio !== null ? `NSE A/D ratio ${ratio.toFixed(2)}` : undefined}
                    >
                        {ratio !== null ? `${ratio.toFixed(2)}×` : ''}
                    </span>
                    <span className="text-right text-loss" title="Declining">
                        ↓ {counts ? <LiveValue value={counts.declines} format="count" downloading={downloading} /> : '—'}
                    </span>
                </div>
                <div className={`h-1 overflow-hidden rounded-full ${total ? 'bg-loss/80' : 'bg-muted'}`}>
                    {counts && total > 0 && (
                        <div
                            className="h-full bg-gain motion-safe:transition-[width] duration-[var(--motion-reorder)]"
                            style={{ width: `${advPct}%` }}
                        />
                    )}
                </div>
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
            <svg viewBox="0 0 100 100" className="w-[38%] @min-[200px]:w-[46%] max-w-[108px] min-w-0 shrink" fill="none"
                role="img" aria-label="Advances in green and declines in red. Large to nano cap, outer to inner.">
                {rows.map(({ tier, advances, total }, i) => {
                    // html-to-image copies SVG children without their Tailwind stroke rules.
                    const radius = 46 - i * 9;
                    return (
                        <g key={tier} transform="rotate(-90 50 50)" strokeWidth={7}
                            opacity={!active || active === tier ? 1 : 0.3}
                            onMouseEnter={() => setActive(tier)} onMouseLeave={() => setActive(null)}>
                            <circle cx={50} cy={50} r={radius} stroke={total ? colors.loss : colors.raised} />
                            <circle cx={50} cy={50} r={radius} pathLength={100} strokeDasharray="100 100"
                                strokeDashoffset={total ? 100 - (100 * advances / total) : 100}
                                stroke={colors.gain}
                                className={downloading ? '' : 'motion-safe:transition-[stroke-dashoffset] duration-[var(--motion-metric)]'} />
                        </g>
                    );
                })}
            </svg>
            <div className="grid grow max-w-32 gap-0.5 text-[11px] @min-[190px]:text-xs @min-[210px]:text-sm leading-5 tabular-nums">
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

function MarketSummary({ data, downloading }: Pick<LiveStatsCardsProps, 'data' | 'downloading'>) {
    const [breadth, setBreadth] = useState<Breadth | null>(null);
    const [intradayPoints, setIntradayPoints] = useState<IntradayBreadthPoint[]>([]);
    const nifty = data.indices.find(index => index.name === 'Nifty 50' && index.currentPrice > 0);
    const niftyUp = (nifty?.percentChange ?? 0) >= 0;

    useEffect(() => {
        let cancelled = false;
        let pending = false;
        let historyPending = false;

        async function refresh() {
            if (pending || document.hidden) return;
            pending = true;
            const counts = await getNSEAdvanceDecline().catch(() => null);
            if (!cancelled) setBreadth(counts);
            pending = false;
        }

        async function refreshHistory() {
            if (historyPending || document.hidden) return;
            historyPending = true;
            const history = await getIntradayMarketBreadth().catch(() => null);
            if (!cancelled && history?.points?.length) {
                setIntradayPoints(history.points);
            }
            historyPending = false;
        }

        refresh();
        refreshHistory();
        const active = data.marketStatus === 'OPEN' || data.marketStatus === 'PRE_OPEN';
        const timer = active ? setInterval(refresh, 10_000) : undefined;
        const historyTimer = active ? setInterval(refreshHistory, 60_000) : undefined;
        document.addEventListener('visibilitychange', refresh);
        return () => {
            cancelled = true;
            clearInterval(timer);
            clearInterval(historyTimer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [data.marketStatus]);

    return (
        <div className="relative z-10 flex h-full flex-col justify-between gap-1.5 p-2 sm:p-3 @min-[280px]:p-4">
            <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                    <p className="text-[10px] @min-[210px]:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        Nifty 50
                    </p>
                    {nifty && (
                        <span
                            className={`rounded-full whitespace-nowrap px-2 py-0.5 text-sm @min-[220px]:text-base font-bold leading-tight tabular-nums ${
                                niftyUp ? 'bg-success/15 text-gain' : 'bg-destructive/15 text-loss'
                            }`}
                        >
                            <LiveValue value={nifty.percentChange} format="percent" downloading={downloading} />
                        </span>
                    )}
                </div>
                <div className="text-[length:clamp(1rem,6.5cqi,1.375rem)] font-bold leading-none tabular-nums">
                    {nifty ? <LiveValue value={nifty.currentPrice} format="index" downloading={downloading} /> : '—'}
                </div>
            </div>
            <BreadthBar counts={breadth} points={intradayPoints} downloading={downloading} />
        </div>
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
            viewport={revealViewport}
            animate={downloading ? "visible" : undefined}
            data-motion-section
        >
            <MetricSlots cards={{
                pnl: (
                    <motion.div variants={itemVariants} data-motion-section className={`@container relative overflow-hidden rounded-xl border shadow-xl ${isPositive ? 'border-success/30 bg-gradient-to-br from-card-alt via-success-deep/40 to-card-alt' : 'border-destructive/30 bg-gradient-to-br from-card-alt via-destructive-deep/40 to-card-alt'}`}>
                        <div className="pointer-events-none absolute inset-0 opacity-40" style={{ background: isPositive ? 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--success) 20%, transparent) 50%, transparent 100%)' : 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--destructive) 20%, transparent) 50%, transparent 100%)', animation: 'metricShimmer var(--metric-cycle) ease-in-out infinite' }} />
                        <div className="relative z-10 flex h-full flex-col justify-between gap-1.5 p-2 sm:p-3 @min-[280px]:p-4">
                            <div className="flex flex-col items-start @min-[200px]:flex-row @min-[200px]:flex-wrap @min-[200px]:items-center justify-between gap-1">
                                <p className={`text-[10px] @min-[210px]:text-[11px] font-medium uppercase tracking-wide ${isPositive ? 'text-success-light/90' : 'text-destructive-light/90'}`}>
                                    {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open P&L' : "Today's P&L"}
                                </p>
                                <span className={`rounded-full whitespace-nowrap px-2.5 py-0.5 text-base @min-[220px]:text-[19px] font-bold leading-tight ${isPositive ? 'bg-success/20 text-success-light' : 'bg-destructive/20 text-destructive-light'}`}>
                                    <LiveValue value={data.dayGainPercent} format="change" downloading={downloading} />
                                </span>
                            </div>
                            <h2 className={`metric-value whitespace-nowrap ${isPositive ? 'text-gain' : 'text-loss'}`}>
                                {privacyMode ? '****' : (
                                    <LiveValue value={data.dayGain} format="pnl" downloading={downloading}
                                        fromZero={!hasAnimatedInitial} onEnd={hasAnimatedInitial ? undefined : () => setHasAnimatedInitial(true)} />
                                )}
                            </h2>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 border-t border-highlight/10 pt-2">
                                <span className="text-[13px] @min-[260px]:text-sm font-medium text-muted-foreground">Total Equity</span>
                                <span className="text-sm @min-[260px]:text-base font-semibold tabular-nums text-foreground">
                                    {privacyMode ? '****' : (
                                        <LiveValue value={data.totalEquity} format="equity" downloading={downloading}
                                            fromZero={!hasAnimatedInitial} onEnd={hasAnimatedInitial ? undefined : () => setHasAnimatedInitial(true)} />
                                    )}
                                </span>
                            </div>
                        </div>
                    </motion.div>
                ),

                market: (
                    <motion.div variants={itemVariants} data-motion-section className="@container relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-card-alt to-primary/10">
                        <MarketSummary data={data} downloading={downloading} />
                    </motion.div>
                ),

                breadth: (
                    <motion.div variants={itemVariants} data-motion-section className="@container relative rounded-xl border border-border shadow-xl overflow-hidden bg-gradient-to-b from-destructive-dark/80 to-destructive-deep/60">
                        <div className="pointer-events-none absolute inset-0 opacity-30 z-20" style={{ background: 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--success) 15%, transparent) 50%, transparent 100%)', animation: 'metricShimmer var(--metric-cycle) ease-in-out infinite' }} />
                        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-32 h-32 bg-success/20 rounded-full blur-3xl z-0" />
                        <motion.div
                            className="absolute bottom-0 left-0 right-0"
                            initial={{ height: 0 }}
                            animate={{ height: `${advPct}%` }}
                            transition={{ duration: downloading ? 0 : timings.breadth, ease: "easeOut" }}
                        >
                            <svg className="absolute -top-3 left-0 w-[200%] h-6" viewBox="0 0 1200 30" preserveAspectRatio="none" style={{ animation: 'metricWave var(--metric-cycle) ease-in-out infinite' }}>
                                <path d="M0,15 C150,30 350,0 600,15 C850,30 1050,0 1200,15 L1200,30 L0,30 Z" fill="url(#liquidGradient)" />
                                <defs><linearGradient id="liquidGradient" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stopColor="color-mix(in srgb, var(--gain) 90%, transparent)" /><stop offset="100%" stopColor="color-mix(in srgb, var(--success) 95%, transparent)" /></linearGradient></defs>
                            </svg>
                            <div className="absolute top-3 left-0 right-0 bottom-0 bg-gradient-to-b from-gain/90 via-success/95 to-success-strong" />
                        </motion.div>
                        <p className="relative px-3 pt-3 @min-[280px]:px-4 @min-[280px]:pt-4 text-[10px] @min-[210px]:text-[11px] font-medium text-foreground/80 uppercase tracking-wide drop-shadow-md">Portfolio Breadth</p>
                        {(['advances', 'declines'] as const).map(key => {
                            const advancing = key === 'advances';
                            return (
                                <div key={key} className={`absolute drop-shadow-md ${advancing ? 'bottom-3 left-3 @min-[280px]:left-4 text-foreground' : 'top-11 right-3 @min-[280px]:right-4 text-right text-caution-100'}`}>
                                    <div className="text-[26px] font-bold leading-none">
                                        <LiveValue value={data[key]} format="count" downloading={downloading} fromZero={!hasAnimatedInitial} />
                                    </div>
                                    <p className="text-[13px] @min-[210px]:text-sm font-semibold">{advancing ? 'Advancing' : 'Declining'}</p>
                                </div>
                            );
                        })}
                    </motion.div>
                ),

                caps: (
                    <motion.div variants={itemVariants} data-motion-section className="@container relative overflow-hidden rounded-xl border border-accent/50 shadow-xl bg-gradient-to-br from-card-alt via-muted/50 to-card-alt">
                        <div className="relative z-10 p-2 sm:p-3 @min-[280px]:px-4 @min-[280px]:pt-4 h-full flex flex-col">
                            <p className="text-[10px] @min-[210px]:text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1">Breadth by MCap</p>
                            <MarketCapRings counts={data.breadthByCategory} downloading={downloading} />
                        </div>
                    </motion.div>
                ),
            }} />
        </motion.div>
    );
});

export default LiveStatsCards;
