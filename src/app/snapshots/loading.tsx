'use client';
import { useSearchParams } from 'next/navigation';
import SnapshotTabs from '@/components/snapshots/SnapshotTabs';
export default function Loading() {
  const view = useSearchParams().get('view');
  return (
    <div aria-busy="true">
      <SnapshotTabs pending view={view === 'weekly' || view === 'monthly' ? view : 'daily'} />
    </div>
  );
}
