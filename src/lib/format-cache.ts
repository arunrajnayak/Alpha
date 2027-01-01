import type { Format } from '@number-flow/react';

const formatterCache = new Map<string, Intl.NumberFormat>();

/**
 * Returns a cached Intl.NumberFormat instance so animated counters
 * never allocate new formatters on every frame.
 */
export function getNumberFormatter(locale: string, format: Format): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(format)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, format);
    formatterCache.set(key, formatter);
  }
  return formatter;
}
