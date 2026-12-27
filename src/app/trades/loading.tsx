import { Bar, PageSkeleton } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <PageSkeleton className="trades-page">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <Bar className="hidden h-7 w-24 sm:block" />
        <Bar className="h-10 w-full sm:ml-auto sm:w-60" />
        <Bar className="h-9 w-24 rounded-full md:w-52" />
        <div className="flex gap-2">
          <Bar className="size-9" /><Bar className="size-9" /><Bar className="size-9" />
        </div>
      </div>
      <TableSkeleton className="min-h-0 flex-1" rows={16} cols={9} />
    </PageSkeleton>
  );
}
