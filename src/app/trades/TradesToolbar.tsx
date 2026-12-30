import type { ReactNode } from 'react';
import { Bar } from '@/components/ui/PageSkeleton';

export function TradesToolbar({ search, children }: { search?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 md:gap-4">
      <h1 className="page-title shrink-0 max-sm:sr-only">
        <span className="gradient-text">Trades</span>
      </h1>

      <div className="flex min-w-0 flex-1 items-center max-sm:flex-wrap max-sm:justify-between sm:justify-end gap-1 md:gap-2.5">
        <div className="relative min-w-0 max-sm:w-full sm:w-60">{search ?? <Bar className="h-11 w-full" />}</div>
        {children ?? (
          <>
            <Bar className="h-11 w-24 rounded-full md:w-52" />
            {[0, 1, 2].map((i) => (
              <Bar key={i} className="size-11" />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
