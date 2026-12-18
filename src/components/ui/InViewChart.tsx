'use client';

import React, { useState, useEffect, useRef } from 'react';

interface InViewChartProps {
  children: React.ReactNode;
  height?: number | string;
  minHeight?: number | string;
  className?: string;
  fallback?: React.ReactNode;
}

/**
 * Viewport-aware chart container.
 * Mounts heavy SVG charts only when within 600px of the visible viewport,
 * and unmounts them again when scrolled far away while preserving measured
 * height to prevent layout shifts or scrollbar jumping.
 */
export default function InViewChart({
  children,
  height,
  minHeight = '360px',
  className = '',
  fallback,
}: InViewChartProps) {
  const [isInView, setIsInView] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      const timer = setTimeout(() => setIsInView(true), 0);
      return () => clearTimeout(timer);
    }

    const element = containerRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (!entry) return;
        if (entry.isIntersecting) {
          setIsInView(true);
        } else {
          // Cache rendered height before unmounting so placeholder preserves scroll position
          if (element.offsetHeight > 0) {
            setMeasuredHeight(element.offsetHeight);
          }
          setIsInView(false);
        }
      },
      {
        rootMargin: '600px 0px',
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  const baseMinHeight = typeof minHeight === 'number' ? `${minHeight}px` : minHeight;
  const effectiveMinHeight =
    !isInView && measuredHeight
      ? `${measuredHeight}px`
      : baseMinHeight;

  const heightStr = height
    ? (typeof height === 'number' ? `${height}px` : height)
    : effectiveMinHeight;

  const style: React.CSSProperties = {
    minHeight: effectiveMinHeight,
    ...(height ? { height: typeof height === 'number' ? `${height}px` : height } : {}),
    contentVisibility: 'auto',
    containIntrinsicSize: `auto ${heightStr}`,
  };

  return (
    <div
      ref={containerRef}
      className={`w-full ${className}`}
      style={style}
    >
      {isInView ? (
        children
      ) : fallback ? (
        fallback
      ) : (
        <div
          className="w-full h-full bg-slate-800/30 rounded-xl animate-pulse"
          style={{ minHeight: effectiveMinHeight }}
        />
      )}
    </div>
  );
}
