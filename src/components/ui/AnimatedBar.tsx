'use client';

import { CardDelay } from './CardReveals';
import { useContext, useEffect, useRef, useState } from 'react';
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
 * Animate the fill with scaleX. Standalone bars use the shared observer.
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
  const cardDelay = useContext(CardDelay);
  const [seen, setSeen] = useState(false);
  const visible = cardDelay === undefined ? seen : cardDelay !== null;
  const settled = instant || cardDelay === 0;
  const elementRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (instant || cardDelay !== undefined || seen) return;
    const element = elementRef.current;
    if (!element) return;
    return observeReveal(element, () => setSeen(true));
  }, [instant, cardDelay, seen]);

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
        transitionDuration: settled ? '0ms' : `${durationMs}ms`,
        transitionDelay: settled || !visible ? '0ms' : `${delayMs + (cardDelay ?? 0) * 1000}ms`,
        transitionTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
      }}
      title={title}
    />
  );
}
