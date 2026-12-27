import { ChartPanel, MetricPlaceholder, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export default function Loading() {
  return (
    <PageSkeleton>
      <TitleBar />
      <div className="panel-grid grid-cols-1 md:grid-cols-3">
        {[0, 1, 2].map(i => <MetricPlaceholder key={i} className="h-36 sm:h-48 md:h-60" />)}
      </div>
      <div className="panel-grid grid-cols-2 lg:h-[390px] lg:grid-cols-5 lg:grid-rows-2">
        <MetricPlaceholder className="col-span-2 min-h-60 lg:row-span-2 lg:min-h-0" />
        <ChartPanel className="col-span-2 min-h-[280px] lg:row-span-2 lg:min-h-0" />
        <MetricPlaceholder className="min-h-[150px]" />
        <MetricPlaceholder className="min-h-[150px]" />
      </div>
      <div className="panel-grid grid-cols-1 lg:grid-cols-8">
        <MetricPlaceholder className="h-[200px] lg:col-span-3" />
        <MetricPlaceholder className="h-[200px] lg:col-span-3" />
        <MetricPlaceholder className="h-[200px] lg:col-span-2" />
      </div>
      <TableSkeleton rows={5} className="h-[300px]" />
      <ChartPanel className="h-[400px]" />
      <ChartPanel className="h-[400px]" />
    </PageSkeleton>
  );
}
