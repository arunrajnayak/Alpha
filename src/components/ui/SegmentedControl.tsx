'use client';

import { ToggleButton as HeroToggle } from '@heroui/react/toggle-button';
import { ToggleButtonGroup } from '@heroui/react/toggle-button-group';
import { LayoutGroup, motion } from 'motion/react';
import { useId, type ReactNode } from 'react';
import { timings } from '@/lib/ui-motion';

type GroupProps<T extends string> = {
  value: T | null;
  onValueChange: (value: T) => void;
  size?: 'small' | 'medium';
  'aria-label': string;
  children: ReactNode;
  className?: string;
};

export function SegmentedControl<T extends string>({
  value, onValueChange, size = 'medium', children, className = '', ...label
}: GroupProps<T>) {
  const id = useId();
  return (
    <LayoutGroup id={id}>
      <ToggleButtonGroup
        {...label}
        className={`alpha-segments ${className}`}
        data-density={size}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={value == null ? [] : [value]}
        onSelectionChange={keys => {
          const [next] = keys;
          // The only keys in this single-select group are its string option IDs.
          if (typeof next === 'string' && next !== value) onValueChange(next as T);
        }}
      >
        {children}
      </ToggleButtonGroup>
    </LayoutGroup>
  );
}

export function ToggleButton({ value, children, ...label }: {
  value: string;
  children: ReactNode;
  title?: string;
  'aria-label'?: string;
}) {
  return (
    <HeroToggle id={value} className="alpha-segment" {...label}>
      {({ isSelected }) => (
        <>
          {isSelected && (
            <motion.span
              aria-hidden="true"
              className="alpha-selection"
              layoutId="selection"
              transition={{ duration: timings.selection, ease: 'easeOut' }}
            />
          )}
          {children}
        </>
      )}
    </HeroToggle>
  );
}
