import { PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <PageSkeleton className="md:p-8">
      <TitleBar />
      <TableSkeleton className="h-[var(--table-height)]" rows={16} />
    </PageSkeleton>
  );
}
