'use client';

import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import DailySnapshotTable, { DailyPending } from './DailySnapshotTable';
import WeeklySnapshotTable, { WeeklySnapshotPending } from './WeeklySnapshotTable';
import MonthlySnapshotTable, { MonthlySnapshotPending } from './MonthlySnapshotTable';
import type { getDailySnapshots } from '@/app/actions/snapshots';
import type { WeeklyPortfolioSnapshot, MonthlyPortfolioSnapshot } from '@prisma/client';
import { useLiveData } from '@/context/LiveDataContext';
interface SnapshotTabsProps {
  pending?: boolean;
  dailySnapshots?: Awaited<ReturnType<typeof getDailySnapshots>>;
  weeklySnapshots?: WeeklyPortfolioSnapshot[];
  monthlySnapshots?: MonthlyPortfolioSnapshot[];
  view: ViewType;
}

type ViewType = 'daily' | 'weekly' | 'monthly';

export default function SnapshotTabs({
  pending,
  dailySnapshots,
  weeklySnapshots = [],
  monthlySnapshots = [],
  view: currentView,
}: SnapshotTabsProps) {
  const { privacyMode } = useLiveData();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const handleViewChange = (newView: ViewType | null) => {
    if (newView !== null) {
      const params = new URLSearchParams(searchParams);
      params.set('view', newView);
      router.push(`${pathname}?${params.toString()}`);
    }
  };

  return (
    <div className="w-full">
      <div className="page-toolbar mb-[var(--section-gap)]">
        <h1 className="page-title">
          <span className="gradient-text">Snapshots</span>
        </h1>
        <SegmentedControl value={currentView} onValueChange={handleViewChange} aria-label="snapshot view" size="medium">
          <ToggleButton value="daily">Daily</ToggleButton>
          <ToggleButton value="weekly">Weekly</ToggleButton>
          <ToggleButton value="monthly">Monthly</ToggleButton>
        </SegmentedControl>
      </div>

      {currentView === 'daily' &&
        (pending ? (
          <DailyPending privacyMode={privacyMode} />
        ) : (
          <DailySnapshotTable initial={dailySnapshots} privacyMode={privacyMode} />
        ))}
      {currentView === 'weekly' &&
        (pending ? (
          <WeeklySnapshotPending privacyMode={privacyMode} />
        ) : (
          <WeeklySnapshotTable snapshots={weeklySnapshots} privacyMode={privacyMode} />
        ))}
      {currentView === 'monthly' &&
        (pending ? (
          <MonthlySnapshotPending privacyMode={privacyMode} />
        ) : (
          <MonthlySnapshotTable snapshots={monthlySnapshots} privacyMode={privacyMode} />
        ))}
    </div>
  );
}
