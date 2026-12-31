'use client';

import { memo } from 'react';
import type { Variants } from 'motion/react';
import { rankingRows } from './RankingFrame';
import RankingCard from './RankingCard';
import type { LiveStockData } from '@/app/actions/live';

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
    const toItem = (stock: LiveStockData) => ({
        symbol: stock.symbol,
        name: stock.symbol,
        percentChange: stock.dayChangePercent,
        dayPnl: privacyMode ? undefined : stock.dayChange * stock.quantity,
    });

    return (
        <>
            <RankingCard kind="gainers" itemVariants={itemVariants} downloading={downloading}
                items={topGainers.filter(stock => stock.dayChangePercent > 0).slice(0, rankingRows).map(toItem)} />
            <RankingCard kind="losers" itemVariants={itemVariants} downloading={downloading}
                items={topLosers.filter(stock => stock.dayChangePercent < 0).slice(0, rankingRows).map(toItem)} />
        </>
    );
});

export default LiveMovers;
