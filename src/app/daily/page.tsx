'use client';

import DailySnapshotTable from '@/components/snapshots/DailySnapshotTable';
import { useLiveData } from '@/context/LiveDataContext';

export default function DailySnapshotPage() {
  const { privacyMode } = useLiveData();
  return <section className="page-stack alpha-enter">
    <h1 className="page-title gradient-text">Daily Snapshots</h1>
    <DailySnapshotTable allDays privacyMode={privacyMode} />
  </section>;
}
