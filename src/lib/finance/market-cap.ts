/**
 * Pure market cap formatting & aggregation utilities (safe for client and server).
 * All market cap values are expressed in Indian Crores (₹ Cr).
 */

/**
 * Formats a market cap value given in Crores (₹ Cr).
 * - compact (default false): "₹5,65,311 Cr"
 * - compact (true):
 *   - >= 1,00,000 Cr (1L Cr): "₹5.65L Cr"
 *   - <  1,00,000 Cr: "₹22,612 Cr"
 */
export function formatMarketCapCr(valueCr: number, opts?: { compact?: boolean }): string {
  if (!Number.isFinite(valueCr) || valueCr <= 0) return '—';
  const compact = opts?.compact ?? false;

  if (compact && valueCr >= 100_000) {
    return `₹${(valueCr / 100_000).toFixed(2)}L Cr`;
  }

  return `₹${Math.round(valueCr).toLocaleString('en-IN')} Cr`;
}

/**
 * Compact axis tick formatter for Recharts YAxis (values in Crores).
 */
export function formatMarketCapAxisTick(valueCr: number): string {
  if (!Number.isFinite(valueCr)) return '';
  if (valueCr >= 100_000) {
    const lCr = valueCr / 100_000;
    return `₹${lCr >= 10 ? lCr.toFixed(0) : lCr.toFixed(1)}L`;
  }
  if (valueCr >= 1_000) {
    return `₹${Math.round(valueCr / 1_000)}k`;
  }
  return `₹${Math.round(valueCr)}`;
}

/**
 * Splits a market cap in Crores into numeric value + unit for animated counters.
 */
export function getMarketCapAnimatedParts(valueCr: number): {
  value: number;
  suffix: string;
  decimals: number;
} {
  if (!Number.isFinite(valueCr) || valueCr <= 0) {
    return { value: 0, suffix: ' Cr', decimals: 0 };
  }
  if (valueCr >= 100_000) {
    return { value: valueCr / 100_000, suffix: 'L Cr', decimals: 2 };
  }
  return { value: Math.round(valueCr), suffix: ' Cr', decimals: 0 };
}
