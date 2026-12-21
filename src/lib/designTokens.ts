// MUI computes contrast and shades from literal colors. Expose the same
// values as custom properties on <html> for Tailwind, portals and plain CSS.
export const colors = {
  'bg-primary': '#0a0f1a',
  'bg-secondary': '#111827',
  'bg-tertiary': '#1f2937',
  'text-primary': '#f9fafb',
  'text-secondary': '#9ca3af',
  'text-muted': '#8995a8',
  'accent-blue': '#3b82f6',
  'accent-indigo': '#6366f1',
  'accent-violet': '#8b5cf6',
  'accent-cyan': '#06b6d4',
  'accent-emerald': '#10b981',
  'accent-amber': '#f59e0b',
  'accent-red': '#ef4444',
  'gain': '#34d399',
  'loss': '#f87171',
  'focus': '#93c5fd',
} as const;

export const colorVariables = Object.fromEntries(
  Object.entries(colors).map(([key, value]) => [`--${key}`, value])
);
