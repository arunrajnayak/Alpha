import { ChartPlaceholder, ProfilePlaceholder } from '@/components/stock/StockPlaceholders';

function Bar({ className }: { className: string }) {
  return <div className={`max-w-full rounded bg-highlight/10 ${className}`} />;
}

function TablePlaceholder({ rows }: { rows: number }) {
  return (
    <div className="glass-card panel-body space-y-2 sm:space-y-4">
      <Bar className="h-4 w-36" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] gap-2 sm:gap-3 border-t border-border-subtle pt-3">
          <Bar className="h-3 w-32" />
          <Bar className="ml-auto h-3 w-12" />
          <Bar className="ml-auto h-3 w-16" />
          <Bar className="ml-auto h-3 w-10" />
        </div>
      ))}
    </div>
  );
}

export default function StockDetailsLoading() {
  return (
    <>
      <span role="status" className="sr-only">Loading stock details…</span>
      <div className="page-stack stock-details" aria-hidden="true">
        <div className="space-y-1 motion-safe:animate-pulse max-sm:pb-3">
          <Bar className="h-6 w-40 md:h-9" />
          <div className="flex items-center gap-2">
            <Bar className="h-3 w-44" />
            <Bar className="hidden h-3 w-24 sm:block" />
            <Bar className="h-5 w-12 rounded-full" />
            <Bar className="h-5 w-24 rounded-full" />
          </div>
        </div>

        <div className="glass-card panel-body flex flex-col gap-1.5 sm:gap-3">
          <div className="flex h-7 pointer-coarse:h-11 items-center gap-2 motion-safe:animate-pulse">
            <Bar className="h-6 w-28" />
            <Bar className="h-6 w-20" />
            <Bar className="hidden h-6 w-24 sm:block" />
            <Bar className="ml-auto h-7 pointer-coarse:h-11 w-11 sm:w-32" />
          </div>
          <div className="h-[220px] sm:h-[340px]">
            <ChartPlaceholder />
          </div>
          <div className="flex flex-col @container gap-1.5 sm:gap-2 border-t border-border-subtle pt-1 lg:flex-row lg:justify-between">
            <div className="grid grid-cols-5 @min-[21.25rem]:grid-cols-10 gap-x-0.5 gap-y-1 sm:flex sm:gap-1">
              {Array.from({ length: 10 }, (_, i) => <Bar key={i} className="h-8 sm:h-[26px] sm:pointer-coarse:h-11 w-full sm:w-10" />)}
            </div>
            <div className="flex gap-2">
              <Bar className="h-8 sm:h-[26px] sm:pointer-coarse:h-11 max-sm:flex-1 w-16" />
              <Bar className="h-8 sm:h-[26px] sm:pointer-coarse:h-11 max-sm:flex-1 w-16" />
              <Bar className="h-8 sm:h-[26px] sm:pointer-coarse:h-11 max-sm:flex-1 w-20" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:gap-4 lg:grid-cols-2">
          <div className="glass-card panel-body flex flex-col justify-center sm:!py-3">
            <ProfilePlaceholder />
          </div>
          <div className="glass-card panel-body grid grid-cols-3 gap-2 sm:gap-4 max-sm:order-first">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="space-y-1.5">
                <Bar className="h-2.5 w-16" />
                <Bar className="h-4 w-20" />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:gap-4 lg:grid-cols-2">
          <div className="glass-card panel-body space-y-2 sm:space-y-4">
            <Bar className="h-4 w-40" />
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="space-y-2">
                <Bar className="h-3 w-32" />
                <Bar className="h-1.5 w-full" />
              </div>
            ))}
          </div>
          <div className="glass-card panel-body flex flex-col gap-1.5 sm:gap-3">
            <Bar className="h-4 w-40" />
            <div className="min-h-40 sm:min-h-48 grow"><ChartPlaceholder /></div>
          </div>
        </div>
        <TablePlaceholder rows={8} />
        <TablePlaceholder rows={6} />
        <div className="grid grid-cols-1 gap-2 sm:gap-4 lg:grid-cols-2">
          <TablePlaceholder rows={3} />
          <TablePlaceholder rows={3} />
        </div>
      </div>
    </>
  );
}
