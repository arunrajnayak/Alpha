import { Bar } from '@/components/ui/PageSkeleton';

export default function Loading() {
  return (
    <div className="page-stack mx-auto max-w-2xl max-md:gap-1!">
      <span role="status" className="sr-only">Loading page…</span>
      <Bar className="h-6 max-md:pointer-coarse:h-11 w-32 animate-pulse" />
      <h1 className="page-title gradient-text">Corporate Actions</h1>
      <div aria-hidden="true" className="page-stack animate-pulse">
        <div className="glass-card panel-body flex flex-col gap-2 md:gap-6">
          {[0, 1, 2, 3, 4].map(field => (
            <div key={field} className={field === 3 ? "space-y-1 min-h-24" : "space-y-1"}>
              <Bar className="h-5 w-24" /><Bar className="h-[var(--control-height)] w-full" />
            </div>
          ))}
          <Bar className="h-[var(--control-height)] w-full" />
        </div>
      </div>
    </div>
  );
}
