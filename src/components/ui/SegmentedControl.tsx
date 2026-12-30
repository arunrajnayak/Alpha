'use client';

import { forwardRef, useCallback, useLayoutEffect, useRef, useState } from 'react';
import ToggleButtonGroup, { type ToggleButtonGroupProps } from '@mui/material/ToggleButtonGroup';
import { styled } from '@mui/material/styles';

// Use small for dense chart filters and medium for page-level views.
// Keep long ranges scrollable within the control, including on touch screens.
const StyledToggleButtonGroup = styled(ToggleButtonGroup)(({ size }) => {
  const compact = size === 'small';
  return {
    position: 'relative',
    minWidth: 0,
    maxWidth: '100%',
    overflowX: 'auto',
    scrollbarWidth: 'thin',
    backgroundColor: 'var(--glass-fill)',
    border: '1px solid var(--glass-border)',
    borderRadius: compact ? 'var(--radius-control)' : '999px',
    '& .segmented-indicator': {
      position: 'absolute',
      top: 0,
      left: 0,
      pointerEvents: 'none',
      zIndex: 0,
      borderRadius: compact ? 'calc(var(--radius-control) - 1px)' : '999px',
      backgroundColor: 'color-mix(in srgb, var(--primary) 20%, transparent)',
      willChange: 'transform, width',
    },
    '@media (prefers-reduced-motion: no-preference)': {
      '& .segmented-indicator[data-ready="true"]': {
        transition:
          'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), height 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
      },
    },
    '& .MuiToggleButton-root': {
      position: 'relative',
      zIndex: 1,
      flexShrink: 0,
      minHeight: compact ? 'var(--compact-height)' : 'var(--control-height)',
      margin: 0,
      border: 0,
      borderRadius: compact ? 0 : '999px',
      padding: compact ? '0 0.625rem' : '0 clamp(0.625rem, 2vw, 1.5rem)',
      color: 'var(--muted-foreground)',
      fontSize: compact ? '0.75rem' : '0.875rem',
      fontWeight: 600,
      whiteSpace: 'nowrap',
      textTransform: 'none',
      backgroundColor: 'transparent',
      transition: 'color 180ms ease, background-color 180ms ease',
      '&:hover': {
        backgroundColor: 'color-mix(in srgb, var(--highlight) 5%, transparent)',
      },
      '&.Mui-selected': {
        color: 'var(--ring)',
        backgroundColor: 'transparent',
        '&:hover': { backgroundColor: 'color-mix(in srgb, var(--primary) 10%, transparent)' },
      },
      '&.Mui-focusVisible': { outline: '2px solid var(--ring)', outlineOffset: -2 },
    },
  };
});

interface IndicatorState {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  ready: boolean;
}

// Consumes any props MUI ToggleButtonGroup injects via React.cloneElement
// so React does not warn about unknown DOM attributes on the sliding indicator.
function SegmentedIndicator({
  indicator,
}: {
  indicator: IndicatorState;
  [key: string]: unknown;
}) {
  return (
    <span
      aria-hidden="true"
      className="segmented-indicator"
      data-ready={indicator.ready ? 'true' : 'false'}
      style={{
        transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
        width: indicator.width,
        height: indicator.height,
        opacity: indicator.visible ? 1 : 0,
      }}
    />
  );
}

export const SegmentedControl = forwardRef<HTMLDivElement, ToggleButtonGroupProps>(
  function SegmentedControl({ children, value, ...props }, forwardedRef) {
    const groupRef = useRef<HTMLDivElement | null>(null);
    const [indicator, setIndicator] = useState<IndicatorState>({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      visible: false,
      ready: false,
    });

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        groupRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef]
    );

    useLayoutEffect(() => {
      const container = groupRef.current;
      if (!container) return;

      const measure = () => {
        const selected = container.querySelector<HTMLElement>('.MuiToggleButton-root.Mui-selected');
        if (!selected) {
          setIndicator(prev => (prev.visible ? { ...prev, visible: false } : prev));
          return;
        }
        const x = selected.offsetLeft;
        const y = selected.offsetTop;
        const width = selected.offsetWidth;
        const height = selected.offsetHeight;
        setIndicator(prev => {
          if (
            prev.visible &&
            prev.x === x &&
            prev.y === y &&
            prev.width === width &&
            prev.height === height
          ) {
            return prev;
          }
          return {
            x,
            y,
            width,
            height,
            visible: true,
            // Only enable CSS transition after the first visible measurement so mount never slides from 0,0.
            ready: prev.visible,
          };
        });
      };

      measure();

      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      observer.observe(container);
      container.querySelectorAll('.MuiToggleButton-root').forEach(btn => observer.observe(btn));
      return () => observer.disconnect();
    }, [value, children]);

    return (
      <StyledToggleButtonGroup ref={setRefs} value={value} {...props}>
        <SegmentedIndicator indicator={indicator} />
        {children}
      </StyledToggleButtonGroup>
    );
  }
);
