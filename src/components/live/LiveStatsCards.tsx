'use client';

import { memo } from 'react';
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
    isMobile: boolean;
    itemVariants: Variants;
    containerVariants: Variants;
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
    const shouldAnimateMount = !hasAnimatedInitial && !downloading;

    const total = data.advances + data.declines || 1;
    const advPct = Math.round((data.advances / total) * 100);

    return (
        <motion.div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
            variants={containerVariants}
            initial={false}
            whileInView="visible"
            viewport={{ once: true, amount: 0.1, margin: "0px 0px -40px 0px" }}
            animate={downloading ? "visible" : undefined}
            data-motion-section
        >
            {/* Total Equity Card */}
            <motion.div variants={itemVariants} data-motion-section className="relative overflow-hidden rounded-2xl border border-violet-500/20 shadow-xl h-[160px] bg-gradient-to-br from-slate-900 via-violet-950/40 to-slate-900">
                <div className="relative z-10 p-5 h-full flex flex-col justify-between">
                    <p className="text-xs font-medium text-violet-300/60 uppercase tracking-wider">Total Equity</p>
                    <h2 className="text-4xl font-bold bg-gradient-to-r from-violet-300 via-purple-200 to-white bg-clip-text text-transparent tabular-nums">
                        {privacyMode ? '****' : shouldAnimateMount ? (
                            <>₹<CountUp
                                start={0}
                                end={data.totalEquity}
                                duration={1.1}
                                formattingFn={(val) => formatNumber(val, 0, 0)}
                                onEnd={() => setHasAnimatedInitial(true)}
                            /></>
                        ) : (
                            `₹${formatNumber(data.totalEquity, 0, 0)}`
                        )}
                    </h2>
                </div>
            </motion.div>

            {/* Day P&L Card */}
            <motion.div variants={itemVariants} data-motion-section className={`relative overflow-hidden rounded-2xl border shadow-xl h-[160px] ${isPositive ? 'border-emerald-500/30 bg-gradient-to-br from-slate-900 via-emerald-900/40 to-slate-900' : 'border-red-500/30 bg-gradient-to-br from-slate-900 via-red-900/40 to-slate-900'}`}>
                <div className="relative z-10 p-5 h-full flex flex-col justify-between">
                    <div className="flex items-start justify-between">
                        <p className={`text-xs font-medium uppercase tracking-wider ${isPositive ? 'text-emerald-300/60' : 'text-red-300/60'}`}>
                            {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open P&L' : "Today's P&L"}
                        </p>
                        <span className={`px-2.5 py-1 rounded-full text-lg font-bold tabular-nums ${isPositive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                            {isPositive ? '↑' : '↓'} {Math.abs(data.dayGainPercent).toFixed(2)}%
                        </span>
                    </div>
                    <h2 className={`text-4xl font-bold whitespace-nowrap tabular-nums ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
                        {privacyMode ? '****' : shouldAnimateMount ? (
                            <>{isPositive ? '+' : '-'}₹<CountUp
                                start={0}
                                end={Math.abs(data.dayGain)}
                                duration={1.1}
                                formattingFn={(val) => formatNumber(val, 0, 0)}
                                onEnd={() => setHasAnimatedInitial(true)}
                            /></>
                        ) : (
                            `${isPositive ? '+' : '-'}₹${formatNumber(Math.abs(data.dayGain), 0, 0)}`
                        )}
                    </h2>
                </div>
            </motion.div>

            {/* Market Breadth Card */}
            <motion.div variants={itemVariants} data-motion-section className="relative rounded-2xl border border-white/10 shadow-xl overflow-hidden h-[160px] bg-gradient-to-b from-red-950/85 to-red-900/65">
                <div
                    className="absolute bottom-0 left-0 right-0 bg-gradient-to-b from-emerald-400/90 via-emerald-500/95 to-emerald-600 transition-[height] duration-500 ease-out border-t border-emerald-300/40"
                    style={{ height: `${advPct}%` }}
                >
                    <div className="absolute bottom-3 left-4 z-10">
                        <span className="text-3xl font-bold text-white tabular-nums" style={{ textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}>
                            {shouldAnimateMount ? (
                                <CountUp
                                    start={0}
                                    end={data.advances}
                                    duration={0.9}
                                    formattingFn={(val) => formatNumber(val)}
                                    onEnd={() => setHasAnimatedInitial(true)}
                                />
                            ) : (
                                formatNumber(data.advances)
                            )}
                        </span>
                        <p className="text-xs text-white font-semibold" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.5)' }}>Advancing</p>
                    </div>
                </div>
                <div className="relative z-10 p-4">
                    <div className="flex items-start justify-between">
                        <p className="text-xs font-medium text-white/50 uppercase tracking-wider">Market Breadth</p>
                        <div className="text-right">
                            <span className="text-2xl font-bold text-orange-200 tabular-nums" style={{ textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}>
                                {shouldAnimateMount ? (
                                    <CountUp
                                        start={0}
                                        end={data.declines}
                                        duration={0.9}
                                        formattingFn={(val) => formatNumber(val)}
                                        onEnd={() => setHasAnimatedInitial(true)}
                                    />
                                ) : (
                                    formatNumber(data.declines)
                                )}
                            </span>
                            <p className="text-xs text-orange-100 font-semibold" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.5)' }}>Declining</p>
                        </div>
                    </div>
                </div>
            </motion.div>

            {/* Breadth by MCap Card */}
            <motion.div variants={itemVariants} data-motion-section className="relative overflow-hidden rounded-2xl border border-slate-700/50 shadow-xl h-auto min-h-[160px] bg-gradient-to-br from-slate-900 via-slate-800/50 to-slate-900">
                <div className="relative z-10 p-4 h-full flex flex-col">
                    <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-2.5">Breadth by MCap</p>
                    <div className="flex-1 flex flex-col justify-center gap-1.5">
                        {(['Large', 'Mid', 'Small', 'Micro', 'Nano'] as const).map((label, idx) => {
                            const categories = ['large', 'mid', 'small', 'micro', 'nano'] as const;
                            const key = categories[idx];
                            const catData = data.breadthByCategory?.[key] || { advances: 0, declines: 0 };
                            const totalCount = catData.advances + catData.declines;
                            const hasStocks = totalCount > 0;
                            const totalCat = totalCount || 1;
                            const advPercent = Math.round((catData.advances / totalCat) * 100);
                            return (
                                <div key={key} className="flex items-center gap-2">
                                    <div className={`flex-1 h-3.5 rounded-full relative overflow-hidden ${hasStocks ? 'bg-red-900/40' : 'bg-slate-800/60 border border-slate-700/40'}`}>
                                        {hasStocks ? (
                                            <>
                                                <div className="absolute inset-0 bg-gradient-to-r from-red-900/60 to-red-800/40" />
                                                <div
                                                    className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-emerald-400/90 to-emerald-600 transition-[width] duration-500 ease-out"
                                                    style={{ width: `${advPercent}%` }}
                                                />
                                            </>
                                        ) : (
                                            <div className="absolute inset-0 bg-slate-800/40" />
                                        )}
                                        <div className="absolute inset-0 flex items-center justify-between px-2 pointer-events-none">
                                            {catData.advances > 0 ? (
                                                <span className="text-[9px] font-extrabold text-emerald-950 z-10">{catData.advances}</span>
                                            ) : <span />}
                                            {catData.declines > 0 ? (
                                                <span className="text-[9px] font-extrabold text-white drop-shadow-md z-10">{catData.declines}</span>
                                            ) : <span />}
                                        </div>
                                    </div>
                                    <span className="text-[10px] text-gray-500 w-10 font-medium">{label}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </motion.div>
        </motion.div>
    );
});

export default LiveStatsCards;
