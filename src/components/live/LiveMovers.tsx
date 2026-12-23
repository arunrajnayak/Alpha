'use client';

import { memo } from 'react';
import type { Variants } from 'framer-motion';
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
        holding: {
            price: stock.currentPrice,
            pnl: privacyMode ? null : stock.dayChange * stock.quantity,
        },
    });

    return (
        <>
            <RankingCard kind="gainers" itemVariants={itemVariants} downloading={downloading}
                items={topGainers.filter(stock => stock.dayChangePercent > 0).slice(0, 6).map(toItem)} />
            <RankingCard kind="losers" itemVariants={itemVariants} downloading={downloading}
                items={topLosers.filter(stock => stock.dayChangePercent < 0).slice(0, 6).map(toItem)} />
        </>
    );
});

export default LiveMovers;
