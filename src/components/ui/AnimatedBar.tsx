'use client';

import { useEffect, useState, useRef } from 'react';

interface AnimatedBarProps {
  targetWidth: number;
  duration?: number;
  delay?: number;
  className?: string;
  title?: string;
}

export default function AnimatedBar({
  targetWidth,
  duration = 1000,
  delay = 0,
  className = '',
  title
}: AnimatedBarProps) {
  const [visible, setVisible] = useState(false);
  const elementRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={elementRef}
      className={className}
      style={{
        width: `${targetWidth}%`,
        transformOrigin: 'left center',
        transform: visible ? 'scaleX(1)' : 'scaleX(0)',
        transitionProperty: 'transform',
        transitionDuration: `${duration}ms`,
        transitionDelay: `${delay}ms`,
        transitionTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
        willChange: visible ? 'auto' : 'transform',
      }}
      title={title}
    />
  );
}
