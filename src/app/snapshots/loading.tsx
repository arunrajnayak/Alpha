import { DailyPending } from '@/components/snapshots/DailySnapshotTable';

const TABS = ['Daily', 'Weekly', 'Monthly'] as const;

export default function Loading() {
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <div className="page-toolbar">
        <h1 className="page-title">
          <span className="gradient-text">Snapshots</span>
        </h1>
        <div
          aria-hidden="true"
          className="inline-flex w-fit max-w-full overflow-hidden rounded-lg border border-border bg-muted/60 p-0.5"
        >
          {TABS.map((tab, i) => (
            <span
              key={tab}
              className={`rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                i === 0 ? 'bg-primary/20 text-foreground' : 'text-muted-foreground'
              }`}
            >
              {tab}
            </span>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="animate-pulse">
        <DailyPending />
      </div>
    </div>
  );
}
