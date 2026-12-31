import { Bar } from './PageSkeleton';

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  className?: string;
  showHeader?: boolean;
}

export default function TableSkeleton({
  rows = 12, cols = 8, className = '', showHeader = true,
}: TableSkeletonProps) {
  // Draw only the columns that fit. Never introduce a scrollbar for placeholder data.
  return (
    <div className={`glass-card overflow-hidden flex flex-col divide-y divide-border-subtle ${className}`} aria-hidden="true">
      {Array.from({ length: rows + Number(showHeader) }, (_, row) => {
        const header = showHeader && row === 0;
        return (
          <div key={row} className={`flex flex-1 items-center gap-3 px-3 sm:gap-6 sm:px-5 ${header ? 'min-h-10 bg-glass-fill' : 'min-h-11 sm:min-h-12'}`}>
            {Array.from({ length: cols }, (_, col) => (
              <div key={col} className={`min-w-0 ${col === 0 ? 'flex-[1.5]' : 'flex-1'} ${col >= 6 ? 'hidden lg:block' : col >= 4 ? 'hidden sm:block' : ''}`}>
                <Bar className={`${col ? 'ml-auto' : ''} ${header ? 'h-2 w-2/3' : row % 3 === col % 3 ? 'h-3 w-3/5' : 'h-3 w-4/5'}`} />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
