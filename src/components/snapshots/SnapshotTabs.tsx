'use client';

import { useState } from 'react';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Box, ToggleButton } from '@mui/material';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import DailySnapshotTable from './DailySnapshotTable';
import WeeklySnapshotTable from './WeeklySnapshotTable';
import MonthlySnapshotTable from './MonthlySnapshotTable';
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

export default function SnapshotTabs({dailySnapshots, weeklySnapshots = [], monthlySnapshots = [], view: currentView}: SnapshotTabsProps) {
    const { privacyMode } = useLiveData();
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();
    const [pending, setPending] = useState<{ from: ViewType; to: ViewType } | null>(null);
    const activeView = pending && pending.from === currentView ? pending.to : currentView;

    const handleViewChange = (event: React.MouseEvent<HTMLElement>, newView: ViewType | null) => {
        if (newView !== null) {
            setPending({ from: currentView, to: newView });
            const params = new URLSearchParams(searchParams);
            params.set('view', newView);
            router.push(`${pathname}?${params.toString()}`);
        }
    };

    return (
        <Box sx={{ width: '100%' }}>
            <div className="page-toolbar mb-[var(--section-gap)]">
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
                    <ToggleButton value="daily">Daily</ToggleButton>
                    <ToggleButton value="weekly">Weekly</ToggleButton>
                    <ToggleButton value="monthly">Monthly</ToggleButton>
                </SegmentedControl>
            </div>
            
            <div key={currentView} className="alpha-enter">
            {currentView === 'daily' && <DailySnapshotTable initial={dailySnapshots} privacyMode={privacyMode} />}
            {currentView === 'weekly' && <WeeklySnapshotTable snapshots={weeklySnapshots} privacyMode={privacyMode} />}
            {currentView === 'monthly' && <MonthlySnapshotTable snapshots={monthlySnapshots} privacyMode={privacyMode} />}
            </div>
        </Box>
    );
}
