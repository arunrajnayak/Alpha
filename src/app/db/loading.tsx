import { Bar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <h1 className="page-title gradient-text">Database Viewer</h1>
      <div aria-hidden="true" className="page-stack animate-pulse">
        <div className="flex flex-wrap gap-2 rounded-lg bg-muted p-2 sm:gap-4 sm:p-4">
          <Bar className="h-10 w-full sm:w-[300px]" />
          <Bar className="h-10 flex-[1_1_15rem] sm:max-w-[400px]" />
        </div>
        <TableSkeleton className="h-[min(700px,var(--table-height))]" rows={14} />
      </div>
    </div>
  );
}
