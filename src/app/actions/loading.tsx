import { Bar, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';

export default function Loading() {
  return (
    <PageSkeleton className="mx-auto max-w-2xl">
      <Bar className="h-8 w-32" />
      <TitleBar />
      <Bar className="h-4 w-3/4" />
      <div className="glass-card panel-body flex flex-col gap-3 sm:gap-6">
        {[0, 1, 2, 3].map(field => (
          <div key={field} className="space-y-1">
            <Bar className="h-5 w-24" /><Bar className="h-11 w-full" />
          </div>
        ))}
        <Bar className="h-12 w-full" />
      </div>
    </PageSkeleton>
  );
}
