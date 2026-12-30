import type { ReactNode } from 'react';
import { ChartPanel } from '@/components/ui/PageSkeleton';

const height = {
  breadth: 'h-[360px] sm:h-[480px] md:h-[580px]',
  distribution: 'h-[310px] sm:h-[390px] md:h-[470px]',
  ath: 'h-[310px] sm:h-[390px] md:h-[470px]',
};

export function MarketChartFrame({ chart, children }: { chart: keyof typeof height; children?: ReactNode }) {
  return (
    <div className="flex flex-col justify-between bg-card-alt/60 backdrop-blur-md border border-border rounded-2xl p-3 sm:p-5 md:p-6 shadow-xl relative overflow-hidden">
      {children ?? <ChartPanel framed={false} className={`${height[chart]} motion-safe:animate-pulse`} />}
    </div>
  );
}
