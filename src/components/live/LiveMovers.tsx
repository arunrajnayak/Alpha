'use client';

import { memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowTrendUp, faArrowTrendDown, faScaleBalanced } from '@fortawesome/free-solid-svg-icons';
import { formatCurrency } from '@/lib/format';
import { LiveStockData } from '@/app/actions/live';
import type { Variants } from 'framer-motion';

interface LiveMoversProps {
    topGainers: LiveStockData[];
    topLosers: LiveStockData[];
    privacyMode: boolean;
    itemVariants: Variants;
    downloading?: boolean;
}

const LiveMovers = memo(function LiveMovers({
    topGainers,
    topLosers,
    privacyMode,
    itemVariants,
    downloading,
}: LiveMoversProps) {
    const validGainers = topGainers.filter(stock => stock.dayChangePercent > 0).slice(0, 6);
    const validLosers = topLosers.filter(stock => stock.dayChangePercent < 0).slice(0, 6);

    return (
        <>
            {/* Top Gainers */}
            <motion.div variants={itemVariants} data-motion-section className="bg-card-alt/50 rounded-xl border border-border-subtle overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border-subtle flex items-center justify-between bg-glass-fill">
                    <h3 className="text-sm font-semibold text-positive-text flex items-center gap-2">
                        <FontAwesomeIcon icon={faArrowTrendUp} /> Top Gainers
                    </h3>
                </div>
                <div className="p-2">
                    <AnimatePresence mode="popLayout">
                        {validGainers.map((stock, index) => (
                            <motion.div 
                                key={stock.symbol} 
                                data-motion-item
                                layout={!downloading}
                                initial={downloading ? false : { opacity: 0, y: 20 }} 
                                animate={{ opacity: 1, y: 0 }} 
                                exit={{ opacity: 0, y: -20 }} 
                                transition={downloading ? { duration: 0 } : { duration: 0.3, delay: index * 0.05 }} 
                                className="flex items-center justify-between px-2 py-1 hover:bg-glass-fill rounded-xl transition-colors"
                            >
                                <div className="flex items-center gap-2">
                                    <div className="w-6 h-6 shrink-0 rounded-full bg-success/20 flex items-center justify-center">
                                        <span className="text-gain text-[11px] font-bold">{index + 1}</span>
                                    </div>
                                    <div>
                                        <h4 className="font-semibold text-foreground text-xs">{stock.symbol}</h4>
                                        <span className="block text-[11px] text-dim">{formatCurrency(stock.currentPrice, 2, 2)}</span>
                                    </div>
                                </div>
                                <div className="text-right text-sm shrink-0">
                                    <span className={`block font-bold ${stock.dayChangePercent >= 0 ? 'text-gain' : 'text-loss'}`}>
                                        {stock.dayChangePercent > 0 ? '+' : ''}{stock.dayChangePercent.toFixed(2)}%
                                    </span>
                                    <span className={`block text-[11px] ${stock.dayChange >= 0 ? 'text-gain/70' : 'text-loss/70'}`}>
                                        {privacyMode ? '****' : (
                                            <>{stock.dayChange > 0 ? '+' : ''}{formatCurrency(stock.dayChange * stock.quantity, 0, 0)}</>
                                        )}
                                    </span>
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    {validGainers.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-8 text-dim opacity-50">
                            <FontAwesomeIcon icon={faScaleBalanced} className="text-3xl mb-2" />
                            <p className="text-sm">No gainers today</p>
                        </div>
                    )}
                </div>
            </motion.div>

            {/* Top Losers */}
            <motion.div variants={itemVariants} data-motion-section className="bg-card-alt/50 rounded-xl border border-border-subtle overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border-subtle flex items-center justify-between bg-glass-fill">
                    <h3 className="text-sm font-semibold text-loss flex items-center gap-2">
                        <FontAwesomeIcon icon={faArrowTrendDown} /> Top Losers
                    </h3>
                </div>
                <div className="p-2">
                    <AnimatePresence mode="popLayout">
                        {validLosers.map((stock, index) => (
                            <motion.div 
                                key={stock.symbol} 
                                data-motion-item
                                layout={!downloading}
                                initial={downloading ? false : { opacity: 0, y: 20 }} 
                                animate={{ opacity: 1, y: 0 }} 
                                exit={{ opacity: 0, y: -20 }} 
                                transition={downloading ? { duration: 0 } : { duration: 0.3, delay: index * 0.05 }} 
                                className="flex items-center justify-between px-2 py-1 hover:bg-glass-fill rounded-xl transition-colors"
                            >
                                <div className="flex items-center gap-2">
                                    <div className="w-6 h-6 shrink-0 rounded-full bg-destructive/20 flex items-center justify-center">
                                        <span className="text-loss text-[11px] font-bold">{index + 1}</span>
                                    </div>
                                    <div>
                                        <h4 className="font-semibold text-foreground text-xs">{stock.symbol}</h4>
                                        <span className="block text-[11px] text-dim">{formatCurrency(stock.currentPrice, 2, 2)}</span>
                                    </div>
                                </div>
                                <div className="text-right text-sm shrink-0">
                                    <span className="block font-bold text-loss">
                                        {stock.dayChangePercent.toFixed(2)}%
                                    </span>
                                    <span className="block text-[11px] text-loss/70">
                                        {privacyMode ? '****' : formatCurrency(stock.dayChange * stock.quantity, 0, 0)}
                                    </span>
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    {validLosers.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-8 text-dim opacity-50">
                            <FontAwesomeIcon icon={faScaleBalanced} className="text-3xl mb-2" />
                            <p className="text-sm">No losers today</p>
                        </div>
                    )}
                </div>
            </motion.div>
        </>
    );
});

export default LiveMovers;
