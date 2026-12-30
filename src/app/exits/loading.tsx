import { Bar, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { ExitsPending } from '@/components/exits/ExitsTable';

export default function Loading() {
  return (
    <PageSkeleton>
      <div className="flex flex-col items-end justify-between gap-[var(--section-gap)] xl:flex-row">
        <div className="flex w-full flex-col gap-2 sm:gap-4 xl:w-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TitleBar />
            <Bar className="h-9 w-40" />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:flex">
            {Array.from({ length: 6 }, (_, i) => (
              <Bar key={i} className="h-8 sm:w-16" />
            ))}
          </div>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 xl:w-auto">
          {[0, 1, 2, 3].map((i) => (
            <Bar key={i} className="h-[60px] xl:w-28" />
          ))}
        </div>
      </div>
      <ExitsPending />
    </PageSkeleton>
  );
}
