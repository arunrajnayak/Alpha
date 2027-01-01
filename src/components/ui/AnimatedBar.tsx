'use client';

import { useEffect, useRef, useState } from 'react';
import { observeReveal } from '@/lib/reveal-observer';

interface AnimatedBarProps {
  targetWidth: number;
  duration?: number;
  delay?: number;
  className?: string;
  title?: string;
  /** Edge the bar scales out from ('left' default; 'right' for negative diverging bars). */
  origin?: 'left' | 'right';
  /** Render immediately at full width (e.g. screenshot capture). */
  instant?: boolean;
}

/**
 * Exact pre-fca0b13 GPU scaleX AnimatedBar reveal powered by the shared
 * IntersectionObserver singleton. Releases `will-change` once visible.
 */
export default function AnimatedBar({
  targetWidth,
  duration = 1000,
  delay = 0,
  className = '',
  title,
  origin = 'left',
  instant = false,
}: AnimatedBarProps) {
  const [visible, setVisible] = useState(instant);
  const elementRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (instant || visible) return;
    const element = elementRef.current;
    if (!element) return;
    return observeReveal(element, () => setVisible(true));
  }, [instant, visible]);

  const clamped = Math.max(0, Math.min(100, targetWidth));
  const durationMs = duration <= 10 ? duration * 1000 : duration;
  const delayMs = delay > 0 && delay < 10 ? delay * 1000 : delay;

  return (
    <div
      ref={elementRef}
      data-animated-bar=""
      className={className}
      style={{
        width: `${clamped}%`,
        transformOrigin: origin === 'right' ? 'right center' : 'left center',
        transform: instant || visible ? 'scaleX(1)' : 'scaleX(0)',
        transitionProperty: 'transform',
        transitionDuration: instant ? '0ms' : `${durationMs}ms`,
        transitionDelay: instant ? '0ms' : `${delayMs}ms`,
        transitionTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
        willChange: instant || visible ? 'auto' : 'transform',
      }}
      title={title}
    />
  );
}
