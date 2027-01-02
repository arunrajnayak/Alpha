'use client';

import { useLiveData } from '@/context/LiveDataContext';
import { Scale } from 'lucide-react';
import { Bar, PageSkeleton } from '@/components/ui/PageSkeleton';
import { ExitsPending } from '@/components/exits/ExitsTable';

const CATEGORIES = ['All', 'Large', 'Mid', 'Small', 'Micro', 'Nano'] as const;
const STAT_LABELS = ['Total Exits', 'Win Rate', 'Total P&L', 'Avg Return'] as const;

export default function Loading() {
  const { privacyMode } = useLiveData();
  return (
    <PageSkeleton className="animate-none">
      <div>
        <div className="mb-[var(--title-gap)]">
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
            className="inline-flex h-[var(--control-height)] w-fit max-w-full overflow-hidden rounded-[var(--radius-control)] border border-border bg-glass-fill p-0"
          >
            {CATEGORIES.map((cat, i) => (
              <span
                key={cat}
                className={`inline-flex h-full shrink-0 items-center rounded-[calc(var(--radius-control)-1px)] px-2 sm:px-3 text-sm font-semibold whitespace-nowrap ${
                  i === 0 ? 'text-ring' : 'text-muted-foreground'
                }`}
                style={i === 0 ? { background: 'var(--selection-fill)', boxShadow: 'inset 0 1px 0 var(--glass-edge)' } : undefined}
              >
                {cat}
              </span>
            ))}
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 xl:w-auto">
            <div className={`grid flex-1 gap-1.5 md:gap-2 xl:flex-initial ${privacyMode ? 'grid-cols-3' : 'grid-cols-2 md:grid-cols-4'}`}>
              {STAT_LABELS.filter(label => !privacyMode || label !== 'Total P&L').map((label) => (
                <div
                  key={label}
                  className="bg-glass-fill rounded-lg px-2.5 sm:px-3 py-1.5 border border-border backdrop-blur-md flex flex-col justify-center min-w-[84px] min-h-11 md:min-h-[52px] max-md:wrap-anywhere"
                >
                  <div className="text-muted-foreground text-[9px] uppercase font-semibold leading-tight">
                    {label}
                  </div>
                  <Bar className="mt-0.5 h-4 sm:h-[18px] w-12 animate-pulse" />
                </div>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="inline-flex h-9 sm:h-[38px] max-md:pointer-coarse:min-h-11 shrink-0 items-center justify-center gap-2 self-center rounded-lg border border-primary/40 px-3.5 py-1.5 text-[13px] font-semibold text-primary-text/80 whitespace-nowrap"
            >
              <Scale size={16} strokeWidth={2} aria-hidden />
              Rebalance Impact
            </div>
          </div>
        </div>
        <ExitsPending />
      </div>
    </PageSkeleton>
  );
}
