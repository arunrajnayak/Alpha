import type { ReactNode } from 'react';
import { Bar, ChartPanel } from '@/components/ui/PageSkeleton';

export const breadthPlotHeight = 'mt-5 h-[270px] sm:h-[320px] md:h-[380px] w-full';

const height = {
  distribution: 'h-[310px] sm:h-[390px] md:h-[470px]',
  ath: 'h-[310px] sm:h-[390px] md:h-[470px]',
};

function BreadthSkeleton() {
  return (
    <div aria-hidden="true" className="animate-pulse">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5">
          <Bar className="size-9 rounded-lg" />
          <div>
            <Bar className="h-6 md:h-7 w-32" />
            <Bar className="h-4 w-20" />
          </div>
          <Bar className="ml-auto md:ml-2 h-7 w-16" />
        </div>
        <div className="w-full md:w-1/2 md:max-w-lg">
          <div className="flex justify-between">
            {[0, 1, 2].map((i) => <Bar key={i} className="h-10 w-1/4" />)}
          </div>
          <Bar className="mt-2 h-1.5 w-full rounded-full" />
        </div>
      </div>

      <div className={`${breadthPlotHeight} flex flex-col`}>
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

export function MarketChartFrame({ chart, children }: { chart: 'breadth' | keyof typeof height; children?: ReactNode }) {
  return (
    <div className="flex flex-col justify-between bg-card-alt/60 backdrop-blur-md border border-border rounded-2xl p-3 sm:p-5 md:p-6 shadow-xl relative overflow-hidden">
      {children ?? (chart === 'breadth' ? <BreadthSkeleton /> : <ChartPanel framed={false} className={`${height[chart]} animate-pulse`} />)}
    </div>
  );
}
