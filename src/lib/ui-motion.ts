// Motion uses seconds. NumberFlow's Web Animations API uses milliseconds.
export const timings = {
  press: 0.08, hover: 0.12, selection: 0.18, panel: 0.24,
  reorder: 0.32, reveal: 0.4, stagger: 0.05, breadth: 1.2,
  metric: 0.45, countUp: 0.7, flash: 0.85,
} as const;

// Shared Option B (High-flair) spring & transition presets aligned with HeroUI v3.
export const springSnappy = { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 } as const;
export const springGentle = { type: 'spring', stiffness: 320, damping: 30, mass: 0.9 } as const;
export const springCard = { type: 'spring', stiffness: 380, damping: 28 } as const;

export const slideDirectionVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? 18 : -18,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: timings.panel, ease: [0.22, 1, 0.36, 1] as const },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? -18 : 18,
    transition: { duration: timings.selection, ease: [0.4, 0, 1, 1] as const },
  }),
};

export const revealViewport = { once: true, amount: 0.1, margin: '0px 0px -40px 0px' };
