import type { ReactNode } from 'react';
import { Bar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export function DatabaseLayout({ controls, children }: { controls?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-stack">
      <h1 className="page-title gradient-text">Database Viewer</h1>
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-line bg-muted p-2 sm:gap-4 sm:p-4">
        {controls ?? (
          <>
            <Bar className="h-12 w-52" />
            <Bar className="h-12 flex-1" />
          </>
        )}
      </div>
      <div className="glass-card flex h-[min(700px,var(--table-height))] min-w-0 flex-col overflow-hidden">
        {children ?? <TableSkeleton rows={14} />}
      </div>
    </div>
  );
}
