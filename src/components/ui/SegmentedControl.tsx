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
    scrollbarWidth: 'none',
    '--segment-height': compact ? 'var(--compact-height)' : 'var(--control-height)',
    backgroundColor: 'var(--glass-fill)',
    border: '1px solid var(--glass-border)',
    borderRadius: 'var(--radius-control)',
    '& .segmented-indicator': {
      position: 'absolute',
      top: 0,
      left: 0,
      pointerEvents: 'none',
      zIndex: 0,
      borderRadius: 'calc(var(--radius-control) - 1px)',
      background: 'var(--selection-fill)',
      boxShadow: 'inset 0 1px 0 var(--glass-edge)',
      willChange: 'transform, width',
    },
    '& .segmented-indicator[data-ready="true"]': {
      transition: 'transform 220ms var(--ease-alpha), width 220ms var(--ease-alpha), opacity 150ms ease',
    },
    '& .MuiToggleButton-root': {
      position: 'relative',
      zIndex: 1,
      flexShrink: 0,
      minHeight: 'calc(var(--segment-height) - 2px)',
      margin: 0,
      border: 0,
      borderRadius: 0,
      padding: compact ? '0 0.625rem' : '0 0.75rem',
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
  function SegmentedControl({ children, value, className, ...props }, forwardedRef) {
    const groupRef = useRef<HTMLDivElement | null>(null);
    const lastSelection = useRef<string | null>(null);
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
          lastSelection.current = null;
          setIndicator(prev => (prev.visible ? { ...prev, visible: false } : prev));
          return;
        }
        const x = selected.offsetLeft;
        const end = x + selected.offsetWidth;
        // Preserve a manual scroll while live prices refresh the parent.
        const selection = [x, end, container.clientWidth].join('/');
        const changed = selection !== lastSelection.current;
        lastSelection.current = selection;
        if (changed && (x < container.scrollLeft + 12 || end > container.scrollLeft + container.clientWidth - 12)) {
          const left = x < container.scrollLeft + 12 ? x - 12 : end - container.clientWidth + 12;
          container.scrollTo({ left, behavior: 'instant' });
        }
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
      <StyledToggleButtonGroup className={`scroll-fade-x scroll-fade-[12px] ${className ?? ''}`} ref={setRefs} value={value} {...props}>
        <SegmentedIndicator indicator={indicator} />
        {children}
      </StyledToggleButtonGroup>
    );
  }
);
