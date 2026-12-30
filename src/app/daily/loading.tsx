import { PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { DailyPending } from '@/components/snapshots/DailySnapshotTable';

export default function Loading() {
  return (
    <PageSkeleton>
      <TitleBar />
      <DailyPending />
    </PageSkeleton>
  );
}
