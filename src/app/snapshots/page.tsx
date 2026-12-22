import SnapshotTabs from '@/components/snapshots/SnapshotTabs';
import { getDailySnapshots, getWeeklySnapshots, getMonthlySnapshots } from '@/app/actions/snapshots';

export default async function SnapshotsPage({ searchParams }: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  if (view === 'weekly') return <SnapshotTabs view="weekly" weeklySnapshots={await getWeeklySnapshots()} />;
  if (view === 'monthly') return <SnapshotTabs view="monthly" monthlySnapshots={await getMonthlySnapshots()} />;
  return <SnapshotTabs view="daily" dailySnapshots={await getDailySnapshots()} />;
}
