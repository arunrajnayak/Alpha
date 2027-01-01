'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { createRevealItemVariants, revealTokens } from '@/lib/ui-motion';

// A single observer per page. Use the observer's geometry because responsive
// grids (notably Live) can place cards in a different order from the DOM.
function createObserver() {
  let observer: IntersectionObserver | undefined;
  const pending = new Map<Element, (index: number) => void>();

  function remove(target: Element) {
    if (!pending.delete(target)) return;
    observer?.unobserve(target);
    if (!pending.size) {
      observer?.disconnect();
      observer = undefined;
    }
  }

  return (card: Element, reveal: (index: number) => void) => {
    if (typeof IntersectionObserver === 'undefined') {
      reveal(0);
      return;
    }
    observer ??= new IntersectionObserver(entries => {
      // A restored scroll position can put cards above the viewport before
      // the first callback. Settle them without spending visible stagger slots.
      const visible = entries.filter(entry => {
        if (!pending.has(entry.target)) return false;
        if (entry.isIntersecting) return true;
        const rect = entry.boundingClientRect;
        if (rect.height && rect.bottom <= (entry.rootBounds?.top ?? 0)) {
          pending.get(entry.target)?.(-1);
          remove(entry.target);
        }
        return false;
      });
      visible
        .sort(({ boundingClientRect: a }, { boundingClientRect: b }) => a.top - b.top || a.left - b.left)
        .forEach(({ target }, index) => {
          pending.get(target)?.(index);
          remove(target);
        });
    });
    pending.set(card, reveal);
    observer.observe(card);
    return () => remove(card);
  };
}

const RevealContext = createContext<ReturnType<typeof createObserver> | 'instant' | null>(null);

// Non-variant content (counts, CSS bar fills and SVG traces) uses the same
// start time. Undefined is standalone, null waits for the card, zero is instant.
export const CardDelay = createContext<number | null | undefined>(undefined);

export function CardReveals({ children, instant }: { children: ReactNode; instant?: boolean }) {
  const [observe] = useState(createObserver);
  return <RevealContext value={instant ? 'instant' : observe}>{children}</RevealContext>;
}

export function useCardReveals() {
  return useContext(RevealContext) !== null;
}

type ViewportCardProps = Pick<HTMLMotionProps<'div'>, 'id' | 'className' | 'style'> & {
  children: ReactNode;
  instant?: boolean;
};

/** Motion variant parent for cards that share a viewport stagger. */
export function ViewportCard({ instant, children, ...props }: ViewportCardProps) {
  const observe = useContext(RevealContext);
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<number>();
  const settled = instant || observe === 'instant' || index === -1;

  useEffect(() => {
    if (typeof observe === 'function' && ref.current && index === undefined && !settled) {
      return observe(ref.current, setIndex);
    }
  }, [observe, index, settled]);

  const state = settled ? 'instant' : index === undefined && observe ? 'hidden' : 'visible';
  const delay = settled ? 0 : Math.min(index ?? 0, revealTokens.maxStaggerIndex) * revealTokens.viewportStagger;
  const variants = useMemo(() => {
    const { hidden, visible } = createRevealItemVariants(false, undefined, delay);
    return {
      hidden,
      visible: {
        ...visible,
        transition: {
          ...visible.transition,
          delayChildren: (i: number) => delay + revealTokens.contentDelay
            + Math.min(i, revealTokens.maxStaggerIndex) * revealTokens.contentStagger,
        },
      },
      instant: { opacity: 1, y: 0, transition: { duration: 0 } },
    };
  }, [delay]);

  return (
    <motion.div
      {...props}
      ref={ref}
      data-reveal-card=""
      data-reveal-state={state}
      variants={variants}
      initial={settled ? 'instant' : 'hidden'}
      animate={state}
      onFocusCapture={() => setIndex(-1)}
    >
      <CardDelay value={settled ? 0 : state === 'hidden' ? null : delay + revealTokens.contentDelay}>
        {children}
      </CardDelay>
    </motion.div>
  );
}
