// Motion uses seconds. NumberFlow's Web Animations API uses milliseconds.
export const timings = {
  press: 0.08, hover: 0.12, selection: 0.18, panel: 0.24,
  reorder: 0.32, reveal: 0.4, stagger: 0.05, breadth: 1.2,
  metric: 0.45, countUp: 0.7, flash: 0.85,
} as const;

export const revealViewport = { once: true, amount: 0.1, margin: '0px 0px -40px 0px' };
