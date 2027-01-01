import { todayISTYmd } from '@/lib/tz';

/**
 * Fast YYYY-MM-DD extraction for snapshot dates stored at UTC midnight of the
 * IST calendar day (`YYYY-MM-DDT00:00:00.000Z`). Falls back to `todayISTYmd`
 * for arbitrary timestamps.
 */
export function toYmdFast(date: Date | string): string {
  if (typeof date === 'string') {
    if (date.length === 10 && date[4] === '-' && date[7] === '-') return date;
    if (date.length >= 19 && date[4] === '-' && date[7] === '-' && date[10] === 'T' && date.slice(11, 19) === '00:00:00') {
      return date.slice(0, 10);
    }
    return todayISTYmd(new Date(date));
  }
  if (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  ) {
    return date.toISOString().slice(0, 10);
  }
  return todayISTYmd(date);
}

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
