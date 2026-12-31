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
          className="inline-flex h-[var(--control-height)] items-center w-full md:w-fit max-w-full overflow-hidden rounded-lg border border-border bg-muted/60 p-0.5"
        >
          {TABS.map((tab) => (
            <span
              key={tab}
              className={`rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                tab.toLowerCase() === view ? 'bg-primary/20 text-foreground' : 'text-muted-foreground'
              }`}
            >
              {tab}
            </span>
          ))}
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
