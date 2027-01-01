'use client';

import { motion } from 'motion/react';
import { cardContentVariants } from '@/lib/ui-motion';
import { useCardReveals } from './CardReveals';
import React, { useState, useEffect } from 'react';

interface InViewChartProps {
  children: React.ReactNode;
  height?: number | string;
  minHeight?: number | string;
  className?: string;
  fallback?: React.ReactNode;
  forceVisible?: boolean;
  margin?: string;
}

/**
 * Viewport-deferred chart container.
 * Only mounts and renders heavy SVG charts (Recharts / Nivo) when within
 * 250px of the visible viewport, preventing massive main-thread CPU thrashing
 * on initial page load.
 */
export default function InViewChart({
  children,
  height,
  minHeight = '360px',
  className = '',
  fallback,
  forceVisible = false,
  margin = "250px 0px",
}: InViewChartProps) {
  const [isInView, setIsInView] = useState(false);
  const scoped = useCardReveals();
  const canObserve = typeof IntersectionObserver !== 'undefined';

  useEffect(() => {
    if (canObserve) return;
    const timer = setTimeout(() => setIsInView(true), 0);
    return () => clearTimeout(timer);
  }, [canObserve]);

  const style: React.CSSProperties = {
    minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight,
    ...(height ? { height: typeof height === 'number' ? `${height}px` : height } : {}),
  };

  return (
    <motion.div
      // Motion pools observers by margin. Prefetch independently of the
      // entrance so expensive charts have time to mount before scrolling in.
      viewport={{ once: true, margin }}
      onViewportEnter={canObserve ? () => setIsInView(true) : undefined}
      variants={scoped ? cardContentVariants : undefined}
      className={`w-full ${className}`}
      style={style}
    >
      {isInView || forceVisible ? (
        children
      ) : fallback ? (
        fallback
      ) : (
        <div
          className="w-full h-full bg-muted/30 rounded-xl animate-pulse"
          style={style}
        />
      )}
    </motion.div>
  );
}
