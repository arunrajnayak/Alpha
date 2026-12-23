'use client';

import { memo } from 'react';
import type { Variants } from 'framer-motion';
import RankingCard from './RankingCard';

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
        <RankingCard kind="performance" itemVariants={itemVariants} downloading={downloading}
            items={filteredIndices.length ? allItems : []} />
    );
});

export default PerformanceRank;
