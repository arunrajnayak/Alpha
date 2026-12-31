'use client';

import { memo, useEffect, useState } from 'react';
import { getNSEAdvanceDecline } from '@/app/actions/market-breadth';
import type { LiveDashboardData } from '@/app/actions/live';
import { MetricSlots } from './MetricFrames';

interface LiveStatsCardsProps {
    data: LiveDashboardData;
    hasAnimatedInitial: boolean;
    setHasAnimatedInitial: (val: boolean) => void;
    downloading: boolean;
    privacyMode: boolean;
}

type Breadth = Pick<LiveDashboardData, 'advances' | 'declines'>;

export default memo(function LiveStatsCards({
    data, downloading, privacyMode, hasAnimatedInitial, setHasAnimatedInitial,
}: LiveStatsCardsProps) {
    const [breadth, setBreadth] = useState<Breadth | null | undefined>(undefined);

    useEffect(() => {
        let cancelled = false;
        let pending = false;

        async function refresh() {
            if (pending || document.hidden) return;
            pending = true;
            const counts = await getNSEAdvanceDecline().catch(() => null);
            if (!cancelled) setBreadth(previous => counts ?? previous ?? null);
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

    return <MetricSlots data={data} market={breadth} downloading={downloading}
        privacyMode={privacyMode} onCountEnd={hasAnimatedInitial ? undefined : () => setHasAnimatedInitial(true)} />;
});
