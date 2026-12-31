'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { DailyPending } from '@/components/snapshots/DailySnapshotTable';
import { WeeklySnapshotPending } from '@/components/snapshots/WeeklySnapshotTable';
import { MonthlySnapshotPending } from '@/components/snapshots/MonthlySnapshotTable';
import { useLiveData } from '@/context/LiveDataContext';

function PendingView({ view }: { view: string }) {
  const { privacyMode } = useLiveData();
  if (view === 'weekly') return <WeeklySnapshotPending privacyMode={privacyMode} />;
  if (view === 'monthly') return <MonthlySnapshotPending privacyMode={privacyMode} />;
  return <DailyPending />;
}

const TABS = ['Daily', 'Weekly', 'Monthly'] as const;

function SnapshotSkeleton({ view }: { view: string }) {
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <div className="page-toolbar">
        <h1 className="page-title">
          <span className="gradient-text">Snapshots</span>
        </h1>
        <div
          aria-hidden="true"
          className="inline-flex h-[var(--control-height)] w-full md:w-fit max-w-full overflow-hidden rounded-[var(--radius-control)] border border-border bg-glass-fill p-0"
        >
          {TABS.map((tab) => {
            const active = tab.toLowerCase() === view;
            return (
              <span
                key={tab}
                className={`inline-flex h-full flex-1 md:flex-none items-center justify-center rounded-[calc(var(--radius-control)-1px)] px-3 text-sm font-semibold whitespace-nowrap ${
                  active ? 'text-ring' : 'text-muted-foreground'
                }`}
                style={active ? { background: 'var(--selection-fill)', boxShadow: 'inset 0 1px 0 var(--glass-edge)' } : undefined}
              >
                {tab}
              </span>
            );
          })}
        </div>
      </div>
      <div aria-hidden="true" className="animate-pulse">
        <PendingView view={view} />
      </div>
    </div>
  );
}

function RequestedView() {
  const view = useSearchParams().get('view');
  return <SnapshotSkeleton view={view === 'weekly' || view === 'monthly' ? view : 'daily'} />;
}

export default function Loading() {
  return (
    <Suspense fallback={<SnapshotSkeleton view="daily" />}>
      <RequestedView />
    </Suspense>
  );
}
