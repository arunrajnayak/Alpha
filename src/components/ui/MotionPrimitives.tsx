'use client';

import type { ReactNode } from 'react';
import { motion, AnimatePresence, type HTMLMotionProps } from 'motion/react';
import { slideDirectionVariants, springCard, springGentle } from '@/lib/ui-motion';

interface InteractiveCardProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  lift?: number;
}

/**
 * Interactive card wrapper with Option B spring hover elevation on fine pointers.
 * Transforms are automatically suppressed during screenshot capture (.snapshot-capturing).
 */
export function InteractiveCard({
  children,
  className = '',
  lift = 2,
  ...props
}: InteractiveCardProps) {
  return (
    <motion.div
      whileHover={{ y: -lift }}
      transition={springCard}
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
