import { PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { WeeklyPending } from '@/app/weekly/WeeklyTable';

export default function Loading() {
  return (
    <PageSkeleton className="md:p-8">
      <TitleBar />
      <WeeklyPending />
    </PageSkeleton>
  );
}
