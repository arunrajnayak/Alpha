import { Bar, PageSkeleton } from '@/components/ui/PageSkeleton';
import { TradesPending } from './TradeHeader';

export default function Loading() {
  return (
    <PageSkeleton className="trades-page">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <Bar className="title-placeholder hidden h-7 w-24 sm:block" />
        <Bar className="h-10 w-full sm:ml-auto sm:w-60" />
        <Bar className="h-9 w-24 rounded-full md:w-52" />
        <div className="flex gap-2">
          <Bar className="size-9 pointer-coarse:size-11" /><Bar className="size-9 pointer-coarse:size-11" /><Bar className="size-9 pointer-coarse:size-11" />
        </div>
      </div>
      <TradesPending />
    </PageSkeleton>
  );
}
