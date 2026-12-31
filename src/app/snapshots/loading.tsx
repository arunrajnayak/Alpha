import { Bar, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { DailyPending } from '@/components/snapshots/DailySnapshotTable';

export default function Loading() {
  return (
    <PageSkeleton>
      <div className="page-toolbar">
        <TitleBar />
        <Bar className="h-[var(--control-height)] w-52 rounded-full sm:w-72" />
      </div>
      <DailyPending />
    </PageSkeleton>
  );
}
