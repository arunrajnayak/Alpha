import type { ReactNode } from 'react';
import { Bar, ChartPanel } from '@/components/ui/PageSkeleton';

const height = {
  breadth: 'h-[290px] sm:h-[304px] md:h-[346px]',
  distribution: 'h-[310px] sm:h-[390px] md:h-[470px]',
  ath: 'h-[310px] sm:h-[390px] md:h-[470px]',
};

function BreadthSkeleton() {
  return (
    <div aria-hidden="true" className={`flex flex-col animate-pulse ${height.breadth}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bar className="size-[26px] rounded-lg shrink-0" />
            <Bar className="h-5 md:h-6 w-32" />
            <Bar className="h-3.5 w-14 sm:w-20" />
          </div>
          <Bar className="h-3.5 w-14 sm:hidden" />
        </div>
        <div className="flex items-center gap-2.5 sm:gap-3">
          <Bar className="h-3.5 w-24" />
          <Bar className="h-3.5 w-14" />
          <Bar className="h-3.5 w-24" />
          <Bar className="hidden sm:block h-3.5 w-14" />
        </div>
      </div>

      <Bar className="mt-2.5 h-1.5 w-full rounded-full" />

      <div className="mt-3 flex flex-1 flex-col min-h-0">
        <div className="flex flex-1 flex-col justify-between py-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-2">
              <Bar className="h-2 w-9 shrink-0" />
              <div className="grow border-t border-dashed border-highlight/10" />
            </div>
          ))}
        </div>
        <div className="flex justify-between pl-11 pr-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Bar key={i} className="h-2 w-9" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function MarketChartFrame({ chart, children }: { chart: keyof typeof height; children?: ReactNode }) {
  return (
    <div className="flex flex-col justify-between bg-card-alt/60 backdrop-blur-md border border-border rounded-2xl p-3 sm:p-5 md:p-6 shadow-xl relative overflow-hidden">
      {children ?? (chart === 'breadth' ? <BreadthSkeleton /> : <ChartPanel framed={false} className={`${height[chart]} animate-pulse`} />)}
    </div>
  );
}
