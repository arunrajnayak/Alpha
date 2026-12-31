'use client';

import {
  Children,
  forwardRef,
  isValidElement,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import { ToggleButton, ToggleButtonGroup } from '@heroui/react';
import type { Key } from 'react-aria-components';
import { springSnappy } from '@/lib/ui-motion';

export interface SegmentedOptionProps {
  value: string | number;
  children: ReactNode;
  className?: string;
  title?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

/**
 * Option marker child for <SegmentedControl>. Renders inside HeroUI ToggleButtonGroup.
 */
export function SegmentedOption(props: SegmentedOptionProps) {
  void props;
  return null;
}

export interface SegmentedControlProps<T extends string | number = string> {
  value: T | null | undefined;
  onChange?: (event: MouseEvent<HTMLElement>, value: T | null) => void;
  exclusive?: boolean;
  size?: 'small' | 'medium';
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  children: ReactNode;
}

interface ParsedOption {
  value: string | number;
  key: string;
  children: ReactNode;
  className?: string;
  title?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

function collectOptions(children: ReactNode): ParsedOption[] {
  const result: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<SegmentedOptionProps>(child)) return;
    if (child.props.value !== undefined) {
      result.push({
        value: child.props.value,
        key: String(child.props.value),
        children: child.props.children,
        className: child.props.className,
        title: child.props.title,
        disabled: child.props.disabled,
        ariaLabel: child.props['aria-label'],
      });
    }
  });
  return result;
}

const noopSubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Glassmorphic segmented control powered by HeroUI v3 ToggleButtonGroup +
 * a motion/react spring `layoutId` pill indicator with smooth horizontal scroll-fade.
 */
export const SegmentedControl = forwardRef<HTMLDivElement, SegmentedControlProps<any>>(
  function SegmentedControl(
    {
      children,
      value,
      onChange,
      exclusive = true,
      size = 'medium',
      fullWidth = false,
      disabled = false,
      className = '',
      'aria-label': ariaLabel,
    },
    forwardedRef
  ) {
    const groupId = useId();
    const groupRef = useRef<HTMLDivElement | null>(null);
    const lastSelectionKey = useRef<string | null>(null);
    const mounted = useSyncExternalStore(noopSubscribe, getClientSnapshot, getServerSnapshot);

    const options = collectOptions(children);
    const compact = size === 'small';
    const selectedKey = value != null ? String(value) : null;
    const selectedKeys = selectedKey !== null ? new Set<Key>([selectedKey]) : new Set<Key>();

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
      if (!container || selectedKey === null) {
        lastSelectionKey.current = null;
        return;
      }

      const scrollIntoViewIfNeeded = () => {
        const selected = container.querySelector<HTMLElement>('[data-selected="true"], [aria-pressed="true"]');
        if (!selected) return;
        const x = selected.offsetLeft;
        const end = x + selected.offsetWidth;
        const key = `${x}/${end}/${container.clientWidth}`;
        const changed = key !== lastSelectionKey.current;
        lastSelectionKey.current = key;
        if (
          changed &&
          (x < container.scrollLeft + 12 || end > container.scrollLeft + container.clientWidth - 12)
        ) {
          const left = x < container.scrollLeft + 12 ? x - 12 : end - container.clientWidth + 12;
          container.scrollTo({ left, behavior: 'instant' });
        }
      };

      scrollIntoViewIfNeeded();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(scrollIntoViewIfNeeded);
      observer.observe(container);
      return () => observer.disconnect();
    }, [selectedKey, children]);

    const handleSelectionChange = (keys: Set<Key>) => {
      if (!onChange) return;
      const nextKey = keys.values().next().value;
      if (nextKey === undefined) {
        if (!exclusive) {
          onChange({} as MouseEvent<HTMLElement>, null);
        }
        return;
      }
      const matched = options.find((opt) => opt.key === String(nextKey));
      onChange({} as MouseEvent<HTMLElement>, matched ? matched.value : nextKey);
    };

    return (
      <ToggleButtonGroup
        ref={setRefs}
        aria-label={ariaLabel}
        selectionMode={exclusive ? 'single' : 'multiple'}
        disallowEmptySelection={exclusive}
        selectedKeys={selectedKeys}
        onSelectionChange={handleSelectionChange}
        isDisabled={disabled}
        fullWidth={fullWidth}
        size={compact ? 'sm' : 'md'}
        className={`alpha-segmented scroll-fade-x scroll-fade-[12px] relative inline-flex min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden p-0 gap-0 border border-border rounded-[var(--radius-control)] bg-glass-fill ${
          fullWidth ? 'w-full' : ''
        } ${className}`}
        style={{
          ['--segment-height' as string]: compact ? 'var(--compact-height)' : 'var(--control-height)',
        }}
      >
        {options.map((opt) => {
          const isSelected = selectedKey === opt.key;
          return (
            <ToggleButton
              key={opt.key}
              id={opt.key}
              isDisabled={opt.disabled}
              aria-label={opt.ariaLabel}
              className={`alpha-segmented-btn relative z-10 shrink-0 flex-nowrap whitespace-nowrap border-0 bg-transparent shadow-none font-semibold transition-colors duration-150 ${
                fullWidth ? 'flex-1' : ''
              } ${
                compact
                  ? 'min-h-[calc(var(--compact-height)-2px)] px-2.5 text-xs rounded-[calc(var(--radius-control)-1px)]'
                  : 'min-h-[calc(var(--control-height)-2px)] px-3 text-sm rounded-[calc(var(--radius-control)-1px)]'
              } ${
                isSelected ? 'text-ring' : 'text-muted-foreground hover:text-foreground'
              } ${opt.className ?? ''}`}
            >
              {isSelected && (
                <motion.span
                  layoutId={mounted ? `segmented-pill-${groupId}` : undefined}
                  aria-hidden="true"
                  transition={springSnappy}
                  className="segmented-indicator pointer-events-none absolute inset-0 -z-10 rounded-[calc(var(--radius-control)-1px)]"
                  style={{
                    background: 'var(--selection-fill)',
                    boxShadow: 'inset 0 1px 0 var(--glass-edge)',
                  }}
                />
              )}
              <span title={opt.title} className="relative z-10 inline-flex items-center justify-center gap-1.5">
                {opt.children}
              </span>
            </ToggleButton>
          );
        })}
      </ToggleButtonGroup>
    );
  }
);
