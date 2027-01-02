import type { ReactNode } from 'react';

export function PageSkeleton({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <>
      <span role="status" className="sr-only">Loading page…</span>
      <div aria-hidden="true" className={`page-stack animate-pulse ${className}`}>
        {children}
      </div>
    </>
  );
}

export function Bar({ className = '' }: { className?: string }) {
  return <div className={`min-w-0 max-w-full rounded-md bg-highlight/10 ${className}`} />;
}

export function TitleBar() {
  return <Bar className="title-placeholder page-title h-lh w-36 sm:w-48" />;
}

export function MetricPlaceholder({ className = '' }: { className?: string }) {
  return (
    <div className={`glass-card panel-body flex flex-col justify-between gap-3 ${className}`}>
      <Bar className="h-3 w-1/2" />
      <Bar className="h-6 w-3/4" />
      <div className="flex justify-between gap-3 border-t border-border-subtle pt-2">
        <Bar className="h-3 w-1/3" /><Bar className="h-3 w-1/4" />
      </div>
    </div>
  );
}

export function ChartPanel({ className = '', framed = true }: { className?: string; framed?: boolean }) {
  return (
    <div aria-hidden="true" className={`${framed ? 'glass-card panel-body' : ''} flex flex-col gap-3 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <Bar className="h-4 w-1/3" /><Bar className="h-7 w-24" />
      </div>
      <div className="flex flex-1 flex-col justify-between py-2">
        {[0, 1, 2, 3, 4].map(i => (
          <div key={i} className="flex items-center gap-2">
            <div className="grow border-t border-dashed border-highlight/10" />
            <Bar className="h-2 w-8" />
          </div>
        ))}
      </div>
      <div className="flex justify-between pr-8">
        {[0, 1, 2, 3].map(i => <Bar key={i} className="h-2 w-9" />)}
      </div>
    </div>
  );
}

export function FieldPanel({ rows = 3 }: { rows?: number }) {
  return (
    <div className="glass-card panel-body space-y-2 md:space-y-3" aria-hidden="true">
      <Bar className="h-5 w-40" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-2 md:gap-4 rounded-xl bg-glass-fill p-2 md:p-3">
          <div className="flex-1 space-y-2"><Bar className="h-3 w-2/3" /><Bar className="h-2 w-full" /></div>
          <Bar className="h-8 w-1/4" />
        </div>
      ))}
    </div>
  );
}
