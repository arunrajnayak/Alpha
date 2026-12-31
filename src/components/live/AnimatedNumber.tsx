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
  glowOnly?: boolean;
}

function AnimatedNumberInner({
  value,
  format,
  className = '',
  prefix = '',
  suffix = '',
  downloading = false,
  highlightOnChange = true,
  glowOnly = false,
}: AnimatedNumberProps) {
  const prevValueRef = useRef<number>(value);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const previous = prevValueRef.current;
    prevValueRef.current = value;
    if (downloading || !highlightOnChange || previous === value) {
      setFlash(null);
      return;
    }
    setFlash(value > previous ? 'up' : 'down');
    const timer = setTimeout(() => setFlash(null), glowOnly ? 1000 : timings.flash * 1000);
    return () => clearTimeout(timer);
  }, [value, downloading, highlightOnChange, glowOnly]);

  const formatted = format ? format(value) : value.toLocaleString('en-IN', { maximumFractionDigits: 2 });

  if (glowOnly) {
    const glow = downloading || !flash ? '' : flash === 'up'
      ? 'text-gain [text-shadow:0_0_12px_var(--success)]'
      : 'text-negative-light [text-shadow:0_0_12px_var(--negative)]';
    return <span className={`tabular-nums ${glow} ${className}`}>{prefix}{formatted}{suffix}</span>;
  }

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
      className={`inline-block tabular-nums font-mono px-1 py-0.5 rounded transition-colors duration-[var(--motion-metric)] ${flashClasses} ${className}`}
      initial={false}
      animate={{ scale: flash ? [1, 1.05, 1] : 1 }}
      transition={{ duration: timings.reorder }}
    >
      {prefix}{formatted}{suffix}
    </motion.span>
  );
}

export default memo(AnimatedNumberInner);
