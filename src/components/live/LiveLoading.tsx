import { Bar, ChartPanel, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function LiveLoading() {
  return (
    <PageSkeleton className="live-stack">
      <div className="page-toolbar">
        <div className="space-y-2"><TitleBar /><Bar className="h-3 w-44" /></div>
        <Bar className="h-10 w-20 md:w-56" />
      </div>
      <div className="live-metrics">
        {/* Today's P&L card */}
        <div className="glass-card flex flex-col justify-between gap-1.5 p-2 sm:p-3 lg:p-4">
          <div className="flex items-center justify-between gap-2">
            <Bar className="h-3 w-20" />
            <Bar className="h-6 w-20 rounded-full" />
          </div>
          <Bar className="h-7 w-2/3" />
          <div className="flex items-center justify-between gap-2 border-t border-highlight/10 pt-2">
            <Bar className="h-3.5 w-20" />
            <Bar className="h-4 w-24" />
          </div>
        </div>

        {/* Nifty 50 + A/D card */}
        <div className="glass-card flex flex-col justify-between gap-1.5 p-2 sm:p-3 lg:p-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Bar className="h-3 w-16" />
              <Bar className="h-6 w-16 rounded-full" />
            </div>
            <Bar className="h-5 w-1/2" />
          </div>
          <div className="space-y-1 border-t border-highlight/10 pt-1.5">
            <Bar className="h-8 w-full" />
            <div className="flex items-center justify-between gap-2">
              <Bar className="h-3.5 w-12" />
              <Bar className="h-3 w-10" />
              <Bar className="h-3.5 w-12" />
            </div>
            <Bar className="h-1 w-full rounded-full" />
          </div>
        </div>

        {/* Portfolio Breadth card */}
        <div className="glass-card relative flex flex-col justify-between overflow-hidden p-3 lg:p-4">
          <div className="flex items-start justify-between gap-2">
            <Bar className="h-3 w-24" />
            <div className="flex flex-col items-end gap-1 pt-5">
              <Bar className="h-6 w-10" />
              <Bar className="h-3 w-16" />
            </div>
          </div>
          <div className="space-y-1">
            <Bar className="h-6 w-10" />
            <Bar className="h-3 w-16" />
          </div>
        </div>

        {/* Breadth by MCap card */}
        <div className="glass-card flex flex-col p-2 sm:p-3 lg:px-4 lg:pt-4">
          <Bar className="mb-1 h-3 w-28" />
          <div className="flex flex-1 items-center justify-center gap-3">
            <div className="aspect-square w-[42%] max-w-[100px] shrink-0 rounded-full border-[6px] border-highlight/10" />
            <div className="grid grow max-w-32 gap-1.5">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <Bar className="h-2.5 w-10" />
                  <Bar className="h-2.5 w-8" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <ChartPanel className="h-[320px] sm:h-[430px]" />
      <div className="glass-card panel-body flex h-[400px] flex-col gap-2 md:h-[480px]">
        <Bar className="h-5 w-40" />
        <div className="grid grow grid-cols-4 grid-rows-3 gap-1">
          <Bar className="col-span-2 row-span-2" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <Bar key={i} />)}
        </div>
      </div>
      <TableSkeleton rows={6} className="h-[360px]" />
      <div className="panel-grid grid-cols-1 lg:grid-cols-3">
        {[0, 1, 2].map(i => <TableSkeleton key={i} cols={3} rows={8} />)}
      </div>
    </PageSkeleton>
  );
}
