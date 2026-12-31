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
  'line': '#374151',
  'subtle': '#d1d5db',
  'dim': '#6b7280',
  'disabled': '#4b5563',
  'highlight': '#fff',
  'shadow-ink': '#000',
  'inset': '#020617',
  'raised': '#1e293b',
  'selection': '#334155',
  'tooltip': '#0c1220',
  'card-alt': '#0f172a',
  'row-hover': '#151f32',
  'axis': '#94a3b8',
  'axis-secondary': '#64748b',
  'nano': '#ff785b',
  'nano-highlight': '#ff9077',
} as const;

export const colorVariables = Object.fromEntries(
  Object.entries(colors).map(([key, value]) => [`--${key}`, value])
);
