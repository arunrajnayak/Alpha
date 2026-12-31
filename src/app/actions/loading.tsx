import { Bar } from '@/components/ui/PageSkeleton';

export default function Loading() {
  return (
    <div className="page-stack mx-auto max-w-2xl">
      <span role="status" className="sr-only">Loading page…</span>
      <h1 className="page-title gradient-text">Corporate Actions</h1>
      <div aria-hidden="true" className="page-stack animate-pulse">
        <Bar className="h-4 w-3/4" />
        <div className="glass-card panel-body flex flex-col gap-3 sm:gap-6">
          {[0, 1, 2, 3].map(field => (
            <div key={field} className="space-y-1">
              <Bar className="h-5 w-24" /><Bar className="h-11 w-full" />
            </div>
          ))}
          <Bar className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}
