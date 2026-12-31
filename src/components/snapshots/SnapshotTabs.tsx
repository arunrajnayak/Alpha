'use client';

import { startTransition, useOptimistic, useState } from 'react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import { DirectionalView } from '@/components/ui/MotionPrimitives';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import DailySnapshotTable, { DailyPending } from './DailySnapshotTable';
import WeeklySnapshotTable, { WeeklySnapshotPending } from './WeeklySnapshotTable';
import MonthlySnapshotTable, { MonthlySnapshotPending } from './MonthlySnapshotTable';
import type { getDailySnapshots } from "@/app/actions/snapshots";
import type { WeeklyPortfolioSnapshot, MonthlyPortfolioSnapshot } from '@prisma/client';
import { useLiveData } from '@/context/LiveDataContext';

interface SnapshotTabsProps {
    dailySnapshots?: Awaited<ReturnType<typeof getDailySnapshots>>;
    weeklySnapshots?: WeeklyPortfolioSnapshot[];
    monthlySnapshots?: MonthlyPortfolioSnapshot[];
    view: ViewType;
}

type ViewType = 'daily' | 'weekly' | 'monthly';
const VIEW_ORDER: Record<ViewType, number> = { daily: 0, weekly: 1, monthly: 2 };

export default function SnapshotTabs({ dailySnapshots, weeklySnapshots = [], monthlySnapshots = [], view: currentView }: SnapshotTabsProps) {
    const { privacyMode } = useLiveData();
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();
    const [activeView, select] = useOptimistic(currentView);
    const [direction, setDirection] = useState(1);

    const handleViewChange = (_event: React.MouseEvent<HTMLElement>, newView: ViewType | null) => {
        if (!newView || newView === activeView) return;
        setDirection(VIEW_ORDER[newView] >= VIEW_ORDER[activeView] ? 1 : -1);
        startTransition(() => {
            select(newView);
            const params = new URLSearchParams(searchParams);
            params.set('view', newView);
            router.push(`${pathname}?${params.toString()}`);
        });
    };

    return (
        <div className="w-full">
            <div className="page-toolbar mb-[var(--title-gap)]">
                <h1 className="page-title">
                    <span className="gradient-text">Snapshots</span>
                </h1>
                <SegmentedControl
                    value={activeView}
                    exclusive
                    onChange={handleViewChange}
                    aria-label="snapshot view"
                    size="medium"
                >
                    <SegmentedOption value="daily">Daily</SegmentedOption>
                    <SegmentedOption value="weekly">Weekly</SegmentedOption>
                    <SegmentedOption value="monthly">Monthly</SegmentedOption>
                </SegmentedControl>
            </div>

            <DirectionalView viewKey={activeView} direction={direction}>
                <div aria-busy={activeView !== currentView}>
                    {activeView === 'daily' && (currentView === activeView
                        ? <DailySnapshotTable initial={dailySnapshots} privacyMode={privacyMode} />
                        : <DailyPending />)}
                    {activeView === 'weekly' && (currentView === activeView
                        ? <WeeklySnapshotTable snapshots={weeklySnapshots} privacyMode={privacyMode} />
                        : <WeeklySnapshotPending privacyMode={privacyMode} />)}
                    {activeView === 'monthly' && (currentView === activeView
                        ? <MonthlySnapshotTable snapshots={monthlySnapshots} privacyMode={privacyMode} />
                        : <MonthlySnapshotPending privacyMode={privacyMode} />)}
                </div>
            </DirectionalView>
        </div>
    );
}
