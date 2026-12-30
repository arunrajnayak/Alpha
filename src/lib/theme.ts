'use client';
import { colors } from './designTokens';
import { createTheme } from '@mui/material/styles';

const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: colors['accent-blue'],
    },
    secondary: {
      main: colors['accent-indigo'],
    },
    background: {
      default: colors['bg-primary'],
      paper: colors['bg-tertiary'],
    },
    text: {
      primary: colors['text-primary'],
      secondary: colors['text-secondary'],
    },
    success: { main: colors['accent-emerald'] },
    error: { main: colors['accent-red'] },
    warning: { main: colors['accent-amber'] },
  },
  typography: {
    fontFamily: 'var(--app-font)',
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          minHeight: 'var(--control-height)',
          lineHeight: 1.4,
          paddingBlock: '0.25rem',
          paddingInline: '0.75rem',
          fontSize: '0.875rem',
          fontWeight: 600,
          '&.MuiButton-sizeSmall': { minHeight: 'var(--compact-height)', fontSize: '0.75rem', paddingInline: '0.625rem' },
          borderRadius: 'var(--radius-control)',
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: { root: { borderRadius: 'var(--radius-control)' } },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontSize: 'var(--section-size)', lineHeight: 1.5, fontWeight: 700 } },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none', // Remove default overlapping gradients in dark mode
          '&.glass-card': { borderRadius: 'var(--radius-panel)' },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 'var(--radius-panel)',
          backgroundColor: 'color-mix(in srgb, var(--popover) 80%, transparent)', // Semi-transparent like glass-card
          backdropFilter: 'blur(20px)',
          border: '1px solid var(--glass-edge)',
        },
      },
    },
  },
});

export default theme;
