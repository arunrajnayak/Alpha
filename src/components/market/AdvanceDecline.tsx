'use client';

import { timings } from '@/lib/ui-motion';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { memo } from 'react';
import { motion } from 'motion/react';

interface AdvanceDeclineProps {
  advancing: number;
  declining: number;
  unchanged: number;
}

export default memo(function AdvanceDecline({ advancing, declining, unchanged }: AdvanceDeclineProps) {
  const total = advancing + declining + unchanged;
  if (total === 0) return null;

  const advPct = (advancing / total) * 100;
  const decPct = (declining / total) * 100;
  const unchPct = (unchanged / total) * 100;

  return (
    <div className="flex flex-col w-full min-w-0 gap-1.5">
      {/* Top Row: Counts */}
      <div className="flex justify-between items-end px-0.5 font-mono tracking-tight text-xs">
        <span className="font-bold text-gain">
          <AnimatedNumber value={advancing} formatOptions={{ useGrouping: false }} /> <span className="text-[10px] font-sans font-medium text-gain/70">adv</span>
        </span>
        {unchanged > 0 && (
          <span className="text-[10px] font-sans text-muted-foreground font-medium">
            <AnimatedNumber value={unchanged} formatOptions={{ useGrouping: false }} /> unch
          </span>
        )}
        <span className="font-bold text-negative">
          <AnimatedNumber value={declining} formatOptions={{ useGrouping: false }} /> <span className="text-[10px] font-sans font-medium text-negative-text/70">dec</span>
        </span>
      </div>
      
      {/* Middle Row: Progress Bar */}
      <div className="relative h-2.5 sm:h-3 w-full rounded-full overflow-hidden flex bg-muted shadow-inner">
        <motion.div
          className="h-full bg-gain"
          initial={{ width: 0 }}
          animate={{ width: `${advPct}%` }}
          transition={{ duration: timings.countUp, ease: 'easeOut' }}
        />
        
        {unchPct > 0 && (
          <motion.div
            className="h-full bg-disabled/[0.8]"
            initial={{ width: 0 }}
            animate={{ width: `${unchPct}%` }}
            transition={{ duration: timings.countUp, ease: 'easeOut', delay: 0.1 }}
          />
        )}
        
        <motion.div
          className="h-full bg-negative"
          initial={{ width: 0 }}
          animate={{ width: `${decPct}%` }}
          transition={{ duration: timings.countUp, ease: 'easeOut', delay: 0.2 }}
        />
      </div>
    </div>
  );
});
