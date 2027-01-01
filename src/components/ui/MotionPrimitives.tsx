'use client';

import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEventHandler,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { motion, AnimatePresence, type HTMLMotionProps } from 'motion/react';
import { observeReveal } from '@/lib/reveal-observer';
import {
  scaleTokens,
  slideDirectionVariants,
  spring,
  springGentle,
} from '@/lib/ui-motion';

interface RevealGroupProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Accepted for API compatibility; child RevealCards handle mount/scroll timing. */
  immediate?: boolean;
  /** Render immediately at rest (e.g. screenshot capture). */
  instant?: boolean;
  /** Optional stagger interval in seconds (CSS handles default 0.1s per-row stagger). */
  stagger?: number;
  /** Optional delay offset before this row starts (seconds). */
  delay?: number;
}

/**
 * Pure CSS stagger group for RevealCards (0s, 0.1s, 0.2s, ... capped at 0.5s).
 * Zero Motion wrapper overhead.
 */
export function RevealGroup({
  children,
  className = '',
  immediate: _immediate,
  instant = false,
  stagger: _stagger,
  delay = 0,
  style,
  ...props
}: RevealGroupProps) {
  const mergedStyle: CSSProperties | undefined =
    !instant && delay > 0
      ? ({ ...style, '--group-delay': `${delay}s` } as CSSProperties)
      : style;

  return (
    <div
      className={className}
      style={mergedStyle}
      data-reveal-group={instant ? undefined : ''}
      {...props}
    >
      {children}
    </div>
  );
}

interface RevealCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Play reveal immediately on mount (above-the-fold). Below-the-fold uses shared IntersectionObserver. */
  immediate?: boolean;
  /** Render immediately at rest (e.g. screenshot capture). */
  instant?: boolean;
  /** Optional explicit stagger index (0..5 -> 0s..0.5s). */
  index?: number;
  /** Optional extra delay in seconds. */
  delay?: number;
  /** True when rendered directly inside a RevealGroup so CSS :nth-child staggers it. */
  grouped?: boolean;
  /** Adds subtle fine-pointer hover lift via CSS class. */
  interactive?: boolean;
  lift?: number;
}

/**
 * Restored pure-CSS `fadeInUp` (0.6s ease-out, translateY(20px) -> 0) reveal card.
 * Uses a single shared IntersectionObserver to animate once when visited on scroll.
 * Automatically reveals immediately if a descendant receives keyboard focus.
 */
export const RevealCard = forwardRef<HTMLDivElement, RevealCardProps>(function RevealCard(
  {
    children,
    className = '',
    immediate = false,
    instant = false,
    index,
    delay = 0,
    grouped = false,
    interactive = false,
    lift: _lift,
    style,
    onFocusCapture,
    ...props
  },
  forwardedRef,
) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = useState(instant || immediate);

  useEffect(() => {
    if (instant || immediate || revealed) return;
    const el = localRef.current;
    if (!el) return;
    return observeReveal(el, () => setRevealed(true));
  }, [instant, immediate, revealed]);

  const setRef = (node: HTMLDivElement | null) => {
    localRef.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  const handleFocusCapture: FocusEventHandler<HTMLDivElement> = (event) => {
    if (!revealed) setRevealed(true);
    onFocusCapture?.(event);
  };

  const explicitDelay =
    !instant && !grouped && (index !== undefined || delay > 0)
      ? Math.min(Math.max(index ?? 0, 0), 5) * 0.1 + delay
      : undefined;

  const mergedStyle: CSSProperties | undefined =
    explicitDelay !== undefined
      ? ({ ...style, '--reveal-delay': `${explicitDelay}s` } as CSSProperties)
      : style;

  const revealClass = instant
    ? ''
    : revealed
      ? 'animate-fade-in-up'
      : 'reveal-pending';

  return (
    <div
      ref={setRef}
      style={mergedStyle}
      onFocusCapture={handleFocusCapture}
      className={`${interactive ? 'alpha-interactive-card ' : ''}${revealClass}${className ? ` ${className}` : ''}`}
      data-reveal-card={instant ? undefined : ''}
      {...props}
    >
      {children}
    </div>
  );
});

interface RevealContentProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  delay?: number;
  instant?: boolean;
}

/**
 * Passthrough wrapper retained for compatibility so inner card content renders
 * cleanly with the parent card's fadeInUp reveal.
 */
export function RevealContent({
  children,
  className = '',
  delay: _delay,
  instant: _instant,
  ...props
}: RevealContentProps) {
  return (
    <div className={className} {...props}>
      {children}
    </div>
  );
}

interface InteractiveCardProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  lift?: number;
}

/**
 * Interactive card wrapper with spring hover elevation on fine pointers and
 * subtle compositor press feedback. Transforms are suppressed during screenshot capture.
 */
export function InteractiveCard({
  children,
  className = '',
  lift = 2,
  ...props
}: InteractiveCardProps) {
  return (
    <motion.div
      initial={{ transform: 'scale(1)' }}
      whileHover={{ y: -lift, transition: spring.highlight }}
      whileTap={{ transform: `scale(${scaleTokens.choice})`, transition: spring.press }}
      className={`alpha-interactive-card ${className}`}
      {...props}
    >
      {children}
    </motion.div>
  );
}

interface DirectionalViewProps {
  /** Key identifying the active sub-view / tab. */
  viewKey: string | number;
  /** Positive slides forward (right -> left); negative slides back (left -> right). */
  direction?: number;
  children: ReactNode;
  className?: string;
}

/**
 * Directional horizontal slide transition for Portfolio, Settings, Demat, and modal sub-views.
 */
export function DirectionalView({
  viewKey,
  direction = 1,
  children,
  className,
}: DirectionalViewProps) {
  return (
    <AnimatePresence mode="wait" custom={direction} initial={false}>
      <motion.div
        key={viewKey}
        custom={direction}
        variants={slideDirectionVariants}
        initial="enter"
        animate="center"
        exit="exit"
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

type AnimatedRowProps = HTMLMotionProps<'tr'> & {
  children: ReactNode;
};

/**
 * Table row with smooth GPU-accelerated layout reordering on sort/filter changes.
 * Only use in non-virtualized tables (never inside TableVirtuoso).
 */
export function AnimatedRow({ children, ...props }: AnimatedRowProps) {
  return (
    <motion.tr
      layout="position"
      transition={springGentle}
      {...props}
    >
      {children}
    </motion.tr>
  );
}
