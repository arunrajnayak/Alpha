import { PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { WeeklyPending } from './WeeklyTable';

export default function Loading() {
  return (
    <PageSkeleton className="md:px-8 md:pb-8">
      <TitleBar />
      <WeeklyPending />
    </PageSkeleton>
  );
}
