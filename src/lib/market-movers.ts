const MIN_MOVER_CAP_CR = 1_500;

export const MOVER_CAP_LABEL = `> ₹${MIN_MOVER_CAP_CR.toLocaleString('en-IN')} Cr`;

export function isEligibleMover({ marketCap }: { marketCap?: number }): boolean {
  return typeof marketCap === 'number' && Number.isFinite(marketCap) && marketCap > MIN_MOVER_CAP_CR;
}
