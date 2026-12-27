import { Bar, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <PageSkeleton>
      <div className="page-toolbar">
        <TitleBar />
        <Bar className="h-[var(--control-height)] w-52 rounded-full sm:w-72" />
      </div>
      <TableSkeleton className="h-[var(--table-height)]" rows={16} />
    </PageSkeleton>
  );
}
