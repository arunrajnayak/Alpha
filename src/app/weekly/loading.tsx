import { WeeklyPending } from './WeeklyTable';

export default function Loading() {
  return (
    <div className="page-stack md:px-8 md:pb-8">
      <span role="status" className="sr-only">Loading page…</span>
      <h1 className="page-title gradient-text">Weekly Snapshots</h1>
      <div aria-hidden="true" className="animate-pulse">
        <WeeklyPending />
      </div>
    </div>
  );
}
