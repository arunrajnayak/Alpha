import MarketMoodSkeleton from '@/components/market/MarketMoodSkeleton';
import { Bar, ChartPanel, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import TableSkeleton from '@/components/ui/TableSkeleton';

export function IndexPlaceholder({ sector = false }: { sector?: boolean }) {
  return (
    <div className="glass-card panel-body flex min-w-0 flex-col gap-3 md:flex-1">
      <div className="flex justify-between gap-3">
        <Bar className="h-10 w-32" /><Bar className="h-10 w-1/3" />
      </div>
      <div className={`grid-cols-4 grid-rows-3 gap-1 ${sector ? 'grid h-[260px] md:h-[400px]' : 'hidden md:grid md:h-[500px]'}`}>
        <Bar className="col-span-2 row-span-2" />
        {Array.from({ length: 8 }, (_, i) => <Bar key={i} />)}
      </div>
    </div>
  );
}

export function HealthPlaceholder() {
  return (
    <div className="page-stack" aria-hidden="true">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map(i => <Bar key={i} className="h-20 rounded-xl" />)}
      </div>
      <ChartPanel className="h-[340px] sm:h-[420px] md:h-[540px]" />
    </div>
  );
}

export default function MarketSkeleton({ embedded = false }: { embedded?: boolean }) {
  return (
    <PageSkeleton>
      {!embedded && (
        <>
          <div className="page-toolbar">
            <div className="space-y-1"><TitleBar /><Bar className="h-3 w-32" /></div>
            <Bar className="h-8 w-20" />
          </div>
          <div className="grid grid-cols-3 gap-1 sm:flex sm:gap-2">
            {[0, 1, 2, 3, 4, 5].map(i => <Bar key={i} className="h-9 sm:w-24" />)}
          </div>
          <MarketMoodSkeleton />
          <ChartPanel className="h-[360px] sm:h-[440px] md:h-[560px]" />
          {[0, 1].map(i => (
            <div key={i} className="panel-grid grid-cols-1 lg:grid-cols-2">
              <TableSkeleton rows={10} cols={3} /><TableSkeleton rows={10} cols={3} />
            </div>
          ))}
          <ChartPanel className="h-[340px] sm:h-[390px] md:h-[470px]" />
          <Bar className="mx-auto h-4 w-48" />
        </>
      )}
      <div className="flex flex-col gap-2 md:flex-row md:gap-5">
        <div className="grid grid-cols-3 gap-2 md:content-start md:w-[220px] md:grid-cols-1">
          {Array.from({ length: 3 }, (_, i) => (
            <Bar key={i} className="h-[72px] md:h-[88px]" />
          ))}
        </div>
        <IndexPlaceholder />
      </div>
      <IndexPlaceholder sector />
      {!embedded && (
        <>
          <ChartPanel className="h-[310px] sm:h-[390px] md:h-[470px]" />
          <HealthPlaceholder />
          <ChartPanel className="h-96" />
        </>
      )}
    </PageSkeleton>
  );
}
