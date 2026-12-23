'use client';

import LiveValue from './LiveValue';
import { memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowTrendUp, faArrowTrendDown, faScaleBalanced } from '@fortawesome/free-solid-svg-icons';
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
                <div className="px-5 py-3 border-b border-border-subtle flex items-center justify-between bg-glass-fill">
                    <h3 className="text-base font-semibold text-positive-text flex items-center gap-2">
                        <FontAwesomeIcon icon={faArrowTrendUp} /> Top Gainers
                    </h3>
                </div>
                <div className="p-2.5">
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
                                className="flex items-center justify-between px-2 py-[7px] hover:bg-glass-fill rounded-xl transition-colors"
                            >
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 shrink-0 rounded-full bg-success/20 flex items-center justify-center">
                                        <span className="text-gain text-[13px] font-bold">{index + 1}</span>
                                    </div>
                                    <div>
                                        <h4 className="font-semibold text-foreground text-[15px]">{stock.symbol}</h4>
                                        <span className="block text-sm text-dim"><LiveValue value={stock.currentPrice} format="price" downloading={downloading} /></span>
                                    </div>
                                </div>
                                <div className="text-right text-base shrink-0">
                                    <span className={`block font-bold ${stock.dayChangePercent >= 0 ? 'text-gain' : 'text-loss'}`}>
                                        <LiveValue value={stock.dayChangePercent} format="percent" downloading={downloading} />
                                    </span>
                                    <span className={`block text-sm ${stock.dayChange >= 0 ? 'text-gain/70' : 'text-loss/70'}`}>
                                        {privacyMode ? '****' : <LiveValue value={stock.dayChange * stock.quantity} format="pnl" downloading={downloading} />}
                                    </span>
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    {validGainers.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-8 text-dim opacity-50">
                            <FontAwesomeIcon icon={faScaleBalanced} className="text-3xl mb-2" />
                            <p className="text-base">No gainers today</p>
                        </div>
                    )}
                </div>
            </motion.div>

            {/* Top Losers */}
            <motion.div variants={itemVariants} data-motion-section className="bg-card-alt/50 rounded-xl border border-border-subtle overflow-hidden">
                <div className="px-5 py-3 border-b border-border-subtle flex items-center justify-between bg-glass-fill">
                    <h3 className="text-base font-semibold text-loss flex items-center gap-2">
                        <FontAwesomeIcon icon={faArrowTrendDown} /> Top Losers
                    </h3>
                </div>
                <div className="p-2.5">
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
                                className="flex items-center justify-between px-2 py-[7px] hover:bg-glass-fill rounded-xl transition-colors"
                            >
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 shrink-0 rounded-full bg-destructive/20 flex items-center justify-center">
                                        <span className="text-loss text-[13px] font-bold">{index + 1}</span>
                                    </div>
                                    <div>
                                        <h4 className="font-semibold text-foreground text-[15px]">{stock.symbol}</h4>
                                        <span className="block text-sm text-dim"><LiveValue value={stock.currentPrice} format="price" downloading={downloading} /></span>
                                    </div>
                                </div>
                                <div className="text-right text-base shrink-0">
                                    <span className="block font-bold text-loss">
                                        <LiveValue value={stock.dayChangePercent} format="percent" downloading={downloading} />
                                    </span>
                                    <span className="block text-sm text-loss/70">
                                        {privacyMode ? '****' : <LiveValue value={stock.dayChange * stock.quantity} format="pnl" downloading={downloading} />}
                                    </span>
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                    {validLosers.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-8 text-dim opacity-50">
                            <FontAwesomeIcon icon={faScaleBalanced} className="text-3xl mb-2" />
                            <p className="text-base">No losers today</p>
                        </div>
                    )}
                </div>
            </motion.div>
        </>
    );
});

export default LiveMovers;
