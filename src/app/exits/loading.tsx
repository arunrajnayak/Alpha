import { Bar, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { ExitsPending } from '@/components/exits/ExitsTable';

export default function Loading() {
  return (
    <PageSkeleton>
      <div>
        <div className="mb-3 sm:mb-4">
          <TitleBar />
        </div>
        <div className="mb-[var(--title-gap)] flex flex-col items-start justify-between gap-[var(--section-gap)] xl:flex-row xl:items-center">
          <Bar className="h-10 w-full max-w-[380px] rounded-lg" />
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 xl:w-auto">
            <div className="grid flex-1 grid-cols-2 gap-2 md:grid-cols-4 xl:flex-initial">
              {[0, 1, 2, 3].map(i => <Bar key={i} className="h-[46px] rounded-lg xl:w-[92px]" />)}
            </div>
            <Bar className="h-9 w-40 shrink-0 rounded-lg" />
          </div>
        </div>
      </div>
      <ExitsPending />
    </PageSkeleton>
  );
}
