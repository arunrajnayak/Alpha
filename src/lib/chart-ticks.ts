/**
 * Returns evenly spaced month-boundary `dateStr` ticks (max `maxTicks`)
 * so Recharts never crowds or unevenly auto-hides monthly labels.
 */
export function getEvenMonthTicks(
  points: ReadonlyArray<{ dateStr: string }>,
  maxTicks = 10
): string[] {
  const seen = new Set<string>();
  const allMonths: string[] = [];
  for (const d of points) {
    const ym = d.dateStr.slice(0, 7); // yyyy-MM
    if (!seen.has(ym)) {
      seen.add(ym);
      allMonths.push(d.dateStr);
    }
  }
  const stride = allMonths.length > maxTicks ? Math.ceil(allMonths.length / maxTicks) : 1;
  return allMonths.filter((_, i) => i % stride === 0);
}
