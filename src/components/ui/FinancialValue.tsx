'use client';

import NumberFlow, { type Format } from '@number-flow/react';
import { animate } from 'motion/react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { getNumberFormatter } from '@/lib/format-cache';
import { observeReveal } from '@/lib/reveal-observer';
import { timings } from '@/lib/ui-motion';

interface FinancialValueProps {
  value: number;
  duration?: number;
  delay?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  formatOptions?: Format;
  fromZero?: boolean;
  onEnd?: () => void;
  snapshot?: boolean;
}

const EASE_SOFT_OUT = [0.215, 0.61, 0.355, 1] as const;

/**
 * Formats and animates financial numbers.
 * - Initial viewport visit (`fromZero`, default true): uses Motion's single
 *   global frameloop via `animate()` writing directly to `el.textContent`
 *   with a cached `Intl.NumberFormat` — 0 React re-renders per frame, zero
 *   digit clipping, and guaranteed final text on completion.
 * - Live tick updates (`fromZero={false}`): uses NumberFlow for smooth
 *   digit-rolling ticks.
 */
export default function FinancialValue({
  value,
  duration = timings.countUp * 1000,
  delay = 120,
  prefix = '',
  suffix = '',
  decimals = 0,
  className = '',
  formatOptions,
  fromZero = true,
  onEnd,
  snapshot,
}: FinancialValueProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const hasAnimatedRef = useRef(false);
  const [inView, setInView] = useState(!fromZero || !!snapshot);
  const instant = snapshot || !duration;
  const complete = useEffectEvent(() => onEnd?.());

  const formatKey = formatOptions ? JSON.stringify(formatOptions) : `${decimals}:${decimals}`;
  const format = useMemo<Format>(
    () => (formatOptions ?? { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by serialized options to avoid churn from inline literals
    [formatKey],
  );
  const formatter = useMemo(() => getNumberFormatter('en-IN', format), [format]);
  const finalText = Number.isFinite(value) ? `${prefix}${formatter.format(value)}${suffix}` : '—';
  const zeroText = `${prefix}${formatter.format(0)}${suffix}`;

  useEffect(() => {
    if (!fromZero || instant || inView) return;
    const el = ref.current;
    if (!el) return;
    return observeReveal(el, () => setInView(true));
  }, [fromZero, instant, inView]);

  useEffect(() => {
    const el = ref.current;
    if (!fromZero || instant || !inView || !el || !Number.isFinite(value)) return;

    // Subsequent value updates after the initial reveal update text directly.
    if (hasAnimatedRef.current) {
      el.textContent = finalText;
      return;
    }

    hasAnimatedRef.current = true;
    let finished = false;
    el.textContent = zeroText;

    const controls = animate(0, value, {
      duration: duration / 1000,
      delay: delay / 1000,
      ease: EASE_SOFT_OUT,
      onUpdate: (latest) => {
        el.textContent = `${prefix}${formatter.format(latest)}${suffix}`;
      },
      onComplete: () => {
        finished = true;
        el.textContent = finalText;
        complete();
      },
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && !finished) {
        controls.stop();
        finished = true;
        el.textContent = finalText;
        complete();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      controls.stop();
      // Allow React Strict Mode remount to play cleanly instead of stalling at 0.
      if (!finished) {
        hasAnimatedRef.current = false;
      }
    };
  }, [fromZero, instant, inView, value, duration, delay, prefix, suffix, formatter, finalText, zeroText]);

  if (!Number.isFinite(value)) return <span className={className}>—</span>;

  if (instant) {
    return <span className={`tabular-nums ${className}`}>{finalText}</span>;
  }

  // Live tick mode (explicit fromZero={false}): smooth NumberFlow digit rolls.
  if (!fromZero) {
    const timing = { duration, easing: 'cubic-bezier(.215, .61, .355, 1)' };
    return (
      <span ref={ref} aria-label={finalText} className={`tabular-nums ${className}`}>
        <NumberFlow
          respectMotionPreference={false}
          locales="en-IN"
          value={value}
          format={format}
          prefix={prefix}
          suffix={suffix}
          transformTiming={timing}
          spinTiming={timing}
        />
      </span>
    );
  }

  return (
    <span ref={ref} aria-label={finalText} className={`tabular-nums ${className}`}>
      {zeroText}
    </span>
  );
}
