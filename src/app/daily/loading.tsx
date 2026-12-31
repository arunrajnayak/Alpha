import { DailyPending } from '@/components/snapshots/DailySnapshotTable';

export default function Loading() {
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <h1 className="page-title gradient-text">Daily Snapshots</h1>
      <div aria-hidden="true" className="animate-pulse">
        <DailyPending />
      </div>
    </div>
  );
}
