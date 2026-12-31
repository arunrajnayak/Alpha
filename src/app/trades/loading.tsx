import { Bar } from '@/components/ui/PageSkeleton';
import { TradesPending } from './TradeHeader';

export default function Loading() {
  return (
    <div className="page-stack trades-page">
      <span role="status" className="sr-only">Loading page…</span>
      <div className="page-toolbar shrink-0 max-sm:flex-col max-sm:items-stretch!">
        <h1 className="page-title shrink-0">
          <span className="gradient-text">Trades</span>
        </h1>
        <div aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-1 max-sm:flex-wrap max-sm:justify-between sm:justify-end md:gap-2.5 animate-pulse">
          <Bar className="h-10 w-full sm:w-60" />
          <Bar className="h-9 w-24 rounded-full md:w-52" />
          <div className="flex gap-2">
            <Bar className="size-9 pointer-coarse:size-11" />
            <Bar className="size-9 pointer-coarse:size-11" />
            <Bar className="size-9 pointer-coarse:size-11" />
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="animate-pulse">
        <TradesPending />
      </div>
    </div>
  );
}
