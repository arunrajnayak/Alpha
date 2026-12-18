'use client';

import { memo, useEffect, useRef, useState } from 'react';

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
 * Lightweight CSS-only tick-flash number component.
 * Highlights green on price increase and red on decrease without Framer Motion wrappers.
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
      prevValueRef.current = value;
      const t = setTimeout(() => setFlash(null), 650);
      return () => clearTimeout(t);
    } else if (value < prevValueRef.current) {
      setFlash('down');
      prevValueRef.current = value;
      const t = setTimeout(() => setFlash(null), 650);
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
    ? 'bg-emerald-500/20 text-emerald-300'
    : flash === 'down'
    ? 'bg-rose-500/20 text-rose-300'
    : '';

  return (
    <span className={`inline-block tabular-nums font-mono px-1 py-0.5 rounded transition-colors duration-300 ${flashClasses} ${className}`}>
      {prefix}{formatted}{suffix}
    </span>
  );
}

export default memo(AnimatedNumberInner);
