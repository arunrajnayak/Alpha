'use client';

import { memo } from 'react';
import { ease, timings } from '@/lib/ui-motion';
import { motion } from 'motion/react';

interface AdvanceDeclineProps {
  advancing: number;
  declining: number;
  unchanged: number;
}

// Keep segment geometry fixed during the entrance. Animate one layer instead
// of recalculating three widths on every frame.
export function BreadthBar({ advancing, declining, unchanged, className = '' }: AdvanceDeclineProps & { className?: string }) {
  return (
    <div aria-hidden className={`h-2.5 w-full rounded-full overflow-hidden bg-muted shadow-inner ${className}`}>
      <motion.div
        className="flex h-full origin-left"
        variants={{
          hidden: { scaleX: 0 },
          visible: { scaleX: 1, transition: { duration: timings.metric, ease: ease.out } },
          instant: { scaleX: 1, transition: { duration: 0 } },
        }}
      >
        <div className="bg-gain" style={{ flexGrow: advancing }} />
        <div className="bg-disabled/80" style={{ flexGrow: unchanged }} />
        <div className="bg-negative" style={{ flexGrow: declining }} />
      </motion.div>
    </div>
  );
}

export default memo(function AdvanceDecline({ advancing, declining, unchanged }: AdvanceDeclineProps) {
  if (advancing + declining + unchanged === 0) return null;

  return (
    <div className="flex flex-col w-full min-w-0 gap-1.5">
      {/* Top Row: Counts */}
      <div className="flex justify-between items-end px-0.5 font-mono tracking-tight text-xs">
        <span className="font-bold text-gain">
          {advancing} <span className="text-[10px] font-sans font-medium text-gain/70">adv</span>
        </span>
        {unchanged > 0 && (
          <span className="text-[10px] font-sans text-muted-foreground font-medium">
            {unchanged} unch
          </span>
        )}
        <span className="font-bold text-negative">
          {declining} <span className="text-[10px] font-sans font-medium text-negative-text/70">dec</span>
        </span>
      </div>
      <BreadthBar advancing={advancing} declining={declining} unchanged={unchanged} className="sm:h-3" />
    </div>
  );
});
