'use client';

import { motion } from 'motion/react';
import { revealViewport, spring } from '@/lib/ui-motion';

interface AnimatedBarProps {
  targetWidth: number;
  /** Legacy prop accepted for compatibility; delay in ms is converted to seconds. */
  duration?: number;
  delay?: number;
  className?: string;
  title?: string;
  /** Render immediately at target width (e.g. screenshot capture). */
  instant?: boolean;
  /** Edge the bar grows out from ('left' default; 'right' for negative diverging bars). */
  origin?: 'left' | 'right';
}

/**
 * GPU-composited progress/segment bar reveal.
 * Keeps the outer slot at target width inside an overflow-hidden wrapper and
 * slides the inner fill via translateX so rounded corners never stretch and
 * zero layout reflows or per-frame React state updates occur.
 */
export default function AnimatedBar({
  targetWidth,
  delay = 0,
  className = '',
  title,
  instant = false,
  origin = 'left',
}: AnimatedBarProps) {
  const clamped = Math.max(0, Math.min(100, targetWidth));
  const delaySec = delay > 10 ? delay / 1000 : delay;
  const startX = origin === 'right' ? '100%' : '-100%';

  return (
    <div
      className="h-full overflow-hidden shrink-0"
      style={{ width: `${clamped}%` }}
      title={title}
    >
      <motion.div
        className={`h-full w-full ${className}`}
        initial={instant ? { x: '0%' } : { x: startX }}
        whileInView={{ x: '0%' }}
        viewport={revealViewport}
        transition={instant ? { duration: 0 } : { ...spring.number, delay: delaySec }}
      />
    </div>
  );
}
