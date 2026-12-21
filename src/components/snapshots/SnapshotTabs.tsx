'use client';

import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Box, ToggleButton } from '@mui/material';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import DailySnapshotTable from './DailySnapshotTable';
import WeeklySnapshotTable from './WeeklySnapshotTable';
import MonthlySnapshotTable from './MonthlySnapshotTable';
import { DailyPortfolioSnapshot, WeeklyPortfolioSnapshot, MonthlyPortfolioSnapshot } from '@prisma/client';
import { useLiveData } from '@/context/LiveDataContext';
interface SnapshotTabsProps {
    dailySnapshots: DailyPortfolioSnapshot[];
    weeklySnapshots: WeeklyPortfolioSnapshot[];
    monthlySnapshots: MonthlyPortfolioSnapshot[];
    lockDate: string | null;
}

type ViewType = 'daily' | 'weekly' | 'monthly';

export default function SnapshotTabs({dailySnapshots, weeklySnapshots, monthlySnapshots, lockDate}: SnapshotTabsProps) {
    const { privacyMode } = useLiveData();
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();
    const currentView = (searchParams.get('view') as ViewType) || 'daily';

    const handleViewChange = (event: React.MouseEvent<HTMLElement>, newView: ViewType | null) => {
        if (newView !== null) {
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
                    value={currentView}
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
            
            {currentView === 'daily' && <DailySnapshotTable snapshots={dailySnapshots} lockDate={lockDate} privacyMode={privacyMode} />}
            {currentView === 'weekly' && <WeeklySnapshotTable snapshots={weeklySnapshots} privacyMode={privacyMode} />}
            {currentView === 'monthly' && <MonthlySnapshotTable snapshots={monthlySnapshots} privacyMode={privacyMode} />}
        </Box>
    );
}
