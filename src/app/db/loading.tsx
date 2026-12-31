import { Bar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <h1 className="page-title gradient-text">Database Viewer</h1>
      <div aria-hidden="true" className="page-stack animate-pulse">
        <div className="glass-card min-w-0 overflow-hidden">
          <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
            <Bar className="h-[var(--control-height)]" />
            <Bar className="h-[var(--control-height)]" />
            <Bar className="h-[var(--control-height)] sm:w-36" />
          </div>
          <TableSkeleton className="h-[min(65dvh,700px)]" rows={14} />
          <div className="flex justify-between gap-2 p-3">
            <Bar className="h-[var(--control-height)] w-24" />
            <Bar className="h-[var(--control-height)] w-40" />
          </div>
        </div>
      </div>
    </div>
  );
}
