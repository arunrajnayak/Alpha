import { Bar, ChartPanel, MetricPlaceholder, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <PageSkeleton className="live-stack">
      <div className="page-toolbar">
        <div className="space-y-2"><TitleBar /><Bar className="h-3 w-44" /></div>
        <Bar className="h-10 w-20 md:w-56" />
      </div>
      <div className="live-metrics">
        {[0, 1, 2, 3].map(i => <MetricPlaceholder key={i} />)}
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
