'use client';

import NumberFlow, { type Format } from '@number-flow/react';
import { useEffect, useEffectEvent, useState } from 'react';
import { timings } from '@/lib/ui-motion';

interface FinancialValueProps {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  formatOptions?: Format;
  fromZero?: boolean;
  onEnd?: () => void;
  snapshot?: boolean;
}

export default function FinancialValue({
  value, duration = timings.metric * 1000, prefix, suffix, decimals = 0,
  className = '', formatOptions, fromZero, onEnd, snapshot,
}: FinancialValueProps) {
  const [starting, setStarting] = useState(!!fromZero);
  const instant = snapshot || !duration;
  useEffect(() => {
    if (!starting) return;
    const frame = requestAnimationFrame(() => setStarting(false));
    return () => cancelAnimationFrame(frame);
  }, [starting]);

  const complete = useEffectEvent(() => onEnd?.());
  const pending = !!onEnd;
  // A zero first tick and browsers without digit animation emit no finish event.
  useEffect(() => {
    if (!pending || starting || snapshot) return;
    const timer = setTimeout(complete, instant ? 0 : duration);
    return () => clearTimeout(timer);
  }, [starting, pending, instant, snapshot, duration]);

  if (!Number.isFinite(value)) return <span className={className}>—</span>;
  const format = formatOptions ?? { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  const timing = { duration, easing: 'cubic-bezier(.2, .75, .3, 1)' };
  return (
    <span aria-label={instant ? undefined : (prefix ?? '') + value.toLocaleString('en-IN', format) + (suffix ?? '')} className={`tabular-nums ${className}`}>
      {instant ? <>{prefix}{value.toLocaleString('en-IN', format)}{suffix}</> : (
        <NumberFlow respectMotionPreference={false} locales="en-IN" value={starting ? 0 : value} format={format}
          prefix={prefix} suffix={suffix} transformTiming={timing} spinTiming={timing} />
      )}
    </span>
  );
}
