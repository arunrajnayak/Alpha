import { Bar, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { HoldingsPending } from '@/components/portfolio/HoldingsTable';

export default function Loading() {
  return (
    <PageSkeleton>
      <Bar className="h-4 w-56" />
      <div className="page-toolbar">
        <TitleBar />
        <div className="flex flex-wrap gap-2">
          <Bar className="h-9 w-24 sm:w-36" />
          <Bar className="h-9 w-40 rounded-full sm:w-72" />
        </div>
      </div>
      <HoldingsPending />
    </PageSkeleton>
  );
}
