'use client';

import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { styled } from '@mui/material/styles';

// Use small for dense chart filters and medium for page-level views.
// Keep long ranges scrollable within the control, including on touch screens.
export const SegmentedControl = styled(ToggleButtonGroup)(({ size }) => {
  const compact = size === 'small';
  return {
    minWidth: 0,
    maxWidth: '100%',
    overflowX: 'auto',
    scrollbarWidth: 'thin',
    backgroundColor: 'var(--glass-fill)',
    border: '1px solid var(--glass-border)',
    borderRadius: compact ? 'var(--radius-control)' : '999px',
    '& .MuiToggleButton-root': {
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
      '&.Mui-selected': {
        color: 'var(--ring)',
        backgroundColor: 'color-mix(in srgb, var(--primary) 20%, transparent)',
        '&:hover': { backgroundColor: 'color-mix(in srgb, var(--primary) 30%, transparent)' },
      },
      '&.Mui-focusVisible': { outline: '2px solid var(--ring)', outlineOffset: -2 },
    },
  };
});
