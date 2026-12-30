'use client';

import { ToggleButton } from '@heroui/react/toggle-button';
import type { ReactNode } from 'react';

interface SeriesToggleProps {
  selected: boolean;
  onToggle: () => void;
  onHoverChange: (hovered: boolean) => void;
  dimmed: boolean;
  children: ReactNode;
}

export function SeriesToggle({ selected, onToggle, onHoverChange, dimmed, children }: SeriesToggleProps) {
  return (
    <ToggleButton
      isSelected={selected}
      onChange={onToggle}
      onHoverChange={onHoverChange}
      data-dimmed={dimmed || undefined}
      className="alpha-series flex items-center gap-1.5 py-1"
    >
      {children}
    </ToggleButton>
  );
}
