'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { motion, AnimatePresence, type HTMLMotionProps } from 'motion/react';
import {
  createRevealGroupVariants,
  createRevealItemVariants,
  revealViewport,
  scaleTokens,
  slideDirectionVariants,
  spring,
  springGentle,
} from '@/lib/ui-motion';

interface RevealGroupProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  /** Play reveal immediately on mount instead of waiting for viewport intersection. */
  immediate?: boolean;
  /** Render immediately at rest (e.g. screenshot capture). */
  instant?: boolean;
  /** Stagger interval between direct RevealCard children in seconds. */
  stagger?: number;
}

/**
 * Orchestrates staggered compositor-only reveals for a group/row of RevealCards.
 * Capped per group so cards never suffer long multi-second delays.
 */
export function RevealGroup({
  children,
  className = '',
  immediate = false,
  instant = false,
  stagger,
  ...props
}: RevealGroupProps) {
  const variants = useMemo(() => createRevealGroupVariants(instant, stagger), [instant, stagger]);

  return (
    <motion.div
      variants={variants}
      initial={instant ? 'visible' : 'hidden'}
      animate={instant || immediate ? 'visible' : undefined}
      whileInView={instant || immediate ? undefined : 'visible'}
      viewport={instant || immediate ? undefined : revealViewport}
      className={className}
      data-reveal-group
      {...props}
    >
      {children}
    </motion.div>
  );
}

interface RevealCardProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  /** Play reveal immediately on mount when used standalone (above the fold). */
  immediate?: boolean;
  /** Render immediately at rest (e.g. screenshot capture). */
  instant?: boolean;
  /** Optional explicit stagger index when not wrapped in RevealGroup (capped at 5). */
  index?: number;
  /** True when rendered directly inside a RevealGroup so parent orchestrates stagger. */
  grouped?: boolean;
  /** Adds subtle press feedback (0.985) and fine-pointer hover lift (no hover scale). */
  interactive?: boolean;
  /** Lift distance in px on fine-pointer hover when interactive is enabled. */
  lift?: number;
}

/**
 * Unified compositor-only (opacity + transform) card reveal primitive.
 * Automatically reveals immediately if a descendant receives keyboard focus (Rule A17).
 */
export function RevealCard({
  children,
  className = '',
  immediate = false,
  instant = false,
  index,
  grouped = false,
  interactive = false,
  lift = 2,
  onFocusCapture,
  ...props
}: RevealCardProps) {
  const [focused, setFocused] = useState(false);
  const effectiveInstant = instant || focused;
  const variants = useMemo(
    () => createRevealItemVariants(effectiveInstant, grouped ? undefined : index),
    [effectiveInstant, grouped, index],
  );

  const handleFocusCapture: HTMLMotionProps<'div'>['onFocusCapture'] = (event) => {
    if (!focused) setFocused(true);
    onFocusCapture?.(event);
  };

  return (
    <motion.div
      variants={variants}
      initial={grouped ? undefined : effectiveInstant ? 'visible' : 'hidden'}
      animate={grouped ? (effectiveInstant ? 'visible' : undefined) : effectiveInstant || immediate ? 'visible' : undefined}
      whileInView={grouped || effectiveInstant || immediate ? undefined : 'visible'}
      viewport={grouped || effectiveInstant || immediate ? undefined : revealViewport}
      whileHover={interactive && !instant ? { y: -lift, transition: spring.highlight } : undefined}
      whileTap={interactive && !instant ? { scale: scaleTokens.choice, transition: spring.press } : undefined}
      onFocusCapture={handleFocusCapture}
      className={`${interactive ? 'alpha-interactive-card ' : ''}${className}`}
      data-reveal-card
      {...props}
    >
      {children}
    </motion.div>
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
