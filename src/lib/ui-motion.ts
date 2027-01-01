// Motion uses seconds. NumberFlow's Web Animations API uses milliseconds.
export const timings = {
  press: 0.08, hover: 0.12, selection: 0.18, panel: 0.24,
  reorder: 0.32, reveal: 0.6, stagger: 0.1, breadth: 1.2,
  metric: 0.45, countUp: 0.85, flash: 0.85,
} as const;

// Animate UI-aligned easing curves (cubic-bezier tuples for Motion).
export const ease = {
  out: [0.215, 0.61, 0.355, 1] as const,
  soft: [0.215, 0.61, 0.355, 1] as const,
  inOut: [0.77, 0, 0.175, 1] as const,
  away: [0.33, 0.17, 0.67, 0.5] as const,
};

// Animate UI-aligned springs (mass 1 unless noted).
export const spring = {
  press: { type: 'spring', stiffness: 550, damping: 30, restSpeed: 10 } as const,
  highlight: { type: 'spring', stiffness: 500, damping: 40 } as const,
  entrance: { type: 'spring', stiffness: 200, damping: 20 } as const,
  number: { type: 'spring', stiffness: 90, damping: 50 } as const,
};

// Shared card reveal tokens matching globals.css @keyframes fadeInUp.
export const revealTokens = {
  y: 20,
  duration: timings.reveal,
  stagger: timings.stagger,
  maxStaggerIndex: 5,
  viewportStagger: 0.05,
  contentDelay: 0.055,
  contentStagger: 0.018,
} as const;

export const scaleTokens = {
  press: 0.97,
  choice: 0.985,
} as const;

// Shared Option B spring & transition presets aligned with HeroUI v3.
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

// Use amount: 'some' so tall cards on short viewports never stay stuck hidden.
export const revealViewport = { once: true, amount: 'some' as const, margin: '0px' };

export function createRevealGroupVariants(
  instant = false,
  stagger: number = revealTokens.stagger,
  delayChildren = 0,
) {
  return {
    hidden: {},
    visible: {
      transition: instant
        ? { duration: 0, staggerChildren: 0, delayChildren: 0 }
        : { staggerChildren: stagger, delayChildren },
    },
  };
}

export function createRevealItemVariants(
  instant = false,
  index?: number,
  extraDelay = 0,
) {
  const staggerOffset = instant || index === undefined
    ? 0
    : Math.min(Math.max(index, 0), revealTokens.maxStaggerIndex) * revealTokens.stagger;
  const delay = instant ? 0 : staggerOffset + extraDelay;

  return {
    hidden: instant
      ? { opacity: 1, y: 0 }
      : { opacity: 0, y: revealTokens.y },
    visible: {
      opacity: 1,
      y: 0,
      transition: instant
        ? { duration: 0 }
        : { duration: revealTokens.duration, delay, ease: ease.out },
    },
  };
}
// Inherit the card's viewport trigger and delay. Live ticks keep the same
// variant label, so only newly inserted rows play an entrance.
export const cardContentVariants = {
  hidden: { opacity: 0, y: 5 },
  visible: { opacity: 1, y: 0, transition: { duration: timings.panel, ease: ease.out } },
  instant: { opacity: 1, y: 0, transition: { duration: 0 } },
};
