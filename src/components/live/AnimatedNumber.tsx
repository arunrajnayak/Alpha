'use client';

import { timings } from '@/lib/ui-motion';
import { memo, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

interface AnimatedNumberProps {
  value: number;
  format?: (val: number) => string;
  className?: string;
  prefix?: string;
  suffix?: string;
  downloading?: boolean;
  highlightOnChange?: boolean;
}

/**
 * Modern animated number component with Framer Motion and tick flash highlights.
 * Highlights green on price increase and red on decrease, fading back to default.
 */
function AnimatedNumberInner({
  value,
  format,
  className = '',
  prefix = '',
  suffix = '',
  downloading = false,
  highlightOnChange = true,
}: AnimatedNumberProps) {
  const prevValueRef = useRef<number>(value);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    if (downloading || !highlightOnChange) return;

    if (value > prevValueRef.current) {
      setFlash('up');
      const t = setTimeout(() => setFlash(null), timings.flash * 1000);
      prevValueRef.current = value;
      return () => clearTimeout(t);
    } else if (value < prevValueRef.current) {
      setFlash('down');
      const t = setTimeout(() => setFlash(null), timings.flash * 1000);
      prevValueRef.current = value;
      return () => clearTimeout(t);
    }
  }, [value, downloading, highlightOnChange]);

  const formatted = format ? format(value) : value.toLocaleString('en-IN', { maximumFractionDigits: 2 });

  if (downloading) {
    return (
      <span className={`tabular-nums font-mono ${className}`}>
        {prefix}{formatted}{suffix}
      </span>
    );
  }

  const flashClasses = flash === 'up'
    ? 'bg-success/25 text-success-light shadow-[0_0_12px_color-mix(in_srgb,_var(--success)_35%,_transparent)]'
    : flash === 'down'
    ? 'bg-negative/25 text-negative-light shadow-[0_0_12px_color-mix(in_srgb,_var(--negative)_35%,_transparent)]'
    : '';

  return (
    <motion.span
      className={`inline-block tabular-nums font-mono px-1 py-0.5 rounded transition-colors duration-500 ${flashClasses} ${className}`}
      initial={false}
      animate={{ scale: flash ? [1, 1.05, 1] : 1 }}
      transition={{ duration: timings.reorder }}
    >
      {prefix}{formatted}{suffix}
    </motion.span>
  );
}

export default memo(AnimatedNumberInner);
