import type { ReactNode } from 'react';
import { Bar } from '@/components/ui/PageSkeleton';

const metrics = [
  'Market Cap',
  'P/E Ratio',
  'Drawdown',
  'ATH',
  '6M Med Vol',
  'Beta (1Y)',
  '52W Range',
  'Div Yield',
  'Circuit',
] as const;

export function StockMetrics({ values }: { values?: Record<(typeof metrics)[number], ReactNode> }) {
  return (
    <div className="glass-card panel-body flex flex-col h-full max-sm:order-first">
      <div className="grid grid-cols-3 gap-x-1.5 gap-y-2.5 sm:gap-4 max-sm:wrap-anywhere flex-1 content-between">
        {metrics.map((label) => (
          <div key={label} className="space-y-0.5 min-w-0">
            <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">{label}</div>
            {values ? values[label] : <Bar className="h-4 w-20" />}
          </div>
        ))}
      </div>
    </div>
  );
}
