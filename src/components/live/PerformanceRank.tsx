'use client';

import LiveValue from './LiveValue';
import { memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faScaleBalanced } from '@fortawesome/free-solid-svg-icons';
import type { Variants } from 'framer-motion';

interface IndexData {
    name: string;
    symbol: string;
    percentChange: number;
    currentPrice: number;
}

interface PerformanceRankProps {
    dayGainPercent: number;
    indices: IndexData[];
    itemVariants: Variants;
    downloading?: boolean;
}

const PerformanceRank = memo(function PerformanceRank({
    dayGainPercent,
    indices,
    itemVariants,
    downloading,
}: PerformanceRankProps) {
    // Exclude Nifty Bank and Nifty IT from Performance Rank
    const filteredIndices = (indices || []).filter((i) => {
        const name = i.name.toLowerCase();
        const symbol = i.symbol.toLowerCase();
        return name !== 'nifty bank' && name !== 'nifty it' && !symbol.includes('nifty bank') && !symbol.includes('nifty it');
    });

    // Combine portfolio with indices and sort by performance
    const allItems = [
        { name: 'My Portfolio', symbol: 'PORTFOLIO', percentChange: dayGainPercent, isPortfolio: true },
        ...filteredIndices.map(i => ({ ...i, isPortfolio: false }))
    ];
    allItems.sort((a, b) => b.percentChange - a.percentChange);

    return (
        <motion.div variants={itemVariants} data-motion-section className="bg-card-alt/50 rounded-xl border border-border-subtle overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border-subtle flex items-center justify-between bg-glass-fill">
                <h3 className="text-sm font-semibold text-primary-text flex items-center gap-2">
                    <FontAwesomeIcon icon={faScaleBalanced} /> Performance Rank
                </h3>
            </div>
            <div className="p-2">
                <div className="space-y-1">
                    {allItems.length <= 1 ? (
                        <p className="text-center py-8 text-dim">Loading indices...</p>
                    ) : (
                        <AnimatePresence mode="popLayout">
                            {allItems.map((item, index) => (
                                <motion.div 
                                    key={item.symbol} 
                                    data-motion-item
                                    layout={!downloading}
                                    initial={downloading ? false : { opacity: 0, x: -20 }} 
                                    animate={{ opacity: 1, x: 0 }} 
                                    exit={{ opacity: 0, x: 20 }} 
                                    transition={downloading ? { duration: 0 } : { duration: 0.3 }} 
                                    className={`flex items-center justify-between px-2 py-1.5 rounded-xl transition-colors ${
                                        item.isPortfolio 
                                            ? 'bg-primary/10 border border-primary/30'
                                            : 'hover:bg-glass-fill border border-transparent'
                                    }`}
                                >
                                    <div className="flex items-center gap-2">
                                        <div className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold ${
                                            item.isPortfolio 
                                                ? 'bg-primary-50 text-card-alt'
                                                : 'bg-highlight/10 text-muted-foreground'
                                        }`}>
                                            {index + 1}
                                        </div>
                                        <div>
                                            <h4 className={`font-semibold text-xs ${
                                                item.isPortfolio ? 'text-primary-200' : 'text-foreground'
                                            }`}>
                                                {item.name}
                                            </h4>
                                        </div>
                                    </div>
                                    <div className="text-right text-sm shrink-0">
                                        <span className={`font-bold ${
                                            item.percentChange >= 0 ? 'text-gain' : 'text-loss'
                                        }`}>
                                            <LiveValue value={item.percentChange} format="percent" downloading={downloading} />
                                        </span>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    )}
                </div>
            </div>
        </motion.div>
    );
});

export default PerformanceRank;
