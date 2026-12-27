import { Bar, PageSkeleton } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <PageSkeleton className="screener-page">
      <div className="page-toolbar">
        <Bar className="h-6 w-40 sm:w-60" />
        <div className="flex gap-1">
          <Bar className="h-8 w-16" /><Bar className="size-8" /><Bar className="size-8" />
        </div>
      </div>
      <div className="flex shrink-0 flex-col justify-between gap-2 md:min-h-12 md:flex-row">
        <Bar className="h-10 w-full md:w-64" />
        <div className="flex gap-3">
          <Bar className="h-10 w-full md:w-52" /><Bar className="hidden h-10 w-56 md:block" />
        </div>
      </div>
      <TableSkeleton className="min-h-0 rounded-lg" rows={16} cols={11} />
    </PageSkeleton>
  );
}
