'use client';

import { memo, useEffect, useState } from 'react';
import { getNSEAdvanceDecline, getIntradayMarketBreadth, type IntradayMarketBreadthData } from '@/app/actions/market-breadth';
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

    const [history, setHistory] = useState<IntradayMarketBreadthData | null>();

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

        let historyPending = false;
        async function refreshHistory() {
            if (historyPending || document.hidden) return;
            historyPending = true;
            const result = await getIntradayMarketBreadth().catch(() => null);
            if (!cancelled) {
                setHistory(previous => {
                    if (!result) return previous ?? null;
                    if (!result.isToday && data.marketStatus === 'PRE_OPEN') return null;
                    return !result.points.length && previous?.date === result.date ? previous : result;
                });
            }
            historyPending = false;
        }

        refresh();
        refreshHistory();
        const active = data.marketStatus === 'OPEN' || data.marketStatus === 'PRE_OPEN';
        const timer = active ? setInterval(refresh, 60_000) : undefined;
        const historyTimer = active ? setInterval(refreshHistory, 60_000) : undefined;
        document.addEventListener('visibilitychange', refreshHistory);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            cancelled = true;
            clearInterval(timer);
            clearInterval(historyTimer);
            document.removeEventListener('visibilitychange', refreshHistory);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [data.marketStatus]);

    return <MetricSlots data={data} market={breadth} history={history ? history.points : history} downloading={downloading}
        privacyMode={privacyMode} onCountEnd={hasAnimatedInitial ? undefined : () => setHasAnimatedInitial(true)} />;
});
