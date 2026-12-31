import { Scale } from 'lucide-react';
import { Bar, PageSkeleton } from '@/components/ui/PageSkeleton';
import { ExitsPending } from '@/components/exits/ExitsTable';

const CATEGORIES = ['All', 'Large', 'Mid', 'Small', 'Micro', 'Nano'] as const;
const STAT_LABELS = ['Total Exits', 'Win Rate', 'Total P&L', 'Avg Return'] as const;

export default function Loading() {
  return (
    <PageSkeleton className="animate-none">
      <div>
        <div className="mb-3 sm:mb-4">
          <h1 className="page-title">
            <span className="gradient-text">
              <span className="md:hidden">Exits</span>
              <span className="hidden md:inline">Portfolio Exits</span>
            </span>
          </h1>
        </div>
        <div className="mb-[var(--title-gap)] flex flex-col items-start justify-between gap-[var(--section-gap)] xl:flex-row xl:items-center">
          <div
            aria-hidden="true"
            className="inline-flex w-fit max-w-full overflow-hidden rounded-lg border border-border bg-muted/60 p-0.5"
          >
            {CATEGORIES.map((cat, i) => (
              <span
                key={cat}
                className={`rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                  i === 0 ? 'bg-primary/20 text-foreground' : 'text-muted-foreground'
                }`}
              >
                {cat}
              </span>
            ))}
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 xl:w-auto">
            <div className="grid flex-1 grid-cols-2 gap-2 md:grid-cols-4 xl:flex-initial">
              {STAT_LABELS.map((label) => (
                <div
                  key={label}
                  className="bg-glass-fill rounded-lg px-2.5 sm:px-3 py-1.5 border border-border backdrop-blur-md flex flex-col justify-center min-w-[84px]"
                >
                  <div className="text-muted-foreground text-[9px] uppercase font-semibold leading-tight">
                    {label}
                  </div>
                  <Bar className="mt-1 h-4 w-12 animate-pulse" />
                </div>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="inline-flex shrink-0 items-center justify-center gap-2 self-center rounded-lg border border-primary/40 px-3.5 py-1.5 text-[13px] font-semibold text-primary-text/80 whitespace-nowrap"
            >
              <Scale size={16} strokeWidth={2} aria-hidden />
              Rebalance Impact
            </div>
          </div>
        </div>
      </div>
      <ExitsPending />
    </PageSkeleton>
  );
}
