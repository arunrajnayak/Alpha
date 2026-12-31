import { istDayOfWeek, todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';

export type CalendarPeriod = 'WTD' | 'MTD' | 'YTD';

/** Shifts a YYYY-MM-DD calendar date by `deltaDays` in pure UTC calendar arithmetic. */
function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

/**
 * Returns the inclusive IST calendar start date (`YYYY-MM-DD`) of a period:
 * - WTD: Monday of the IST week containing `refYmd`
 * - MTD: 1st of the IST month containing `refYmd`
 * - YTD: Jan 1 of the IST year containing `refYmd`
 */
export function getPeriodStartYmd(period: CalendarPeriod, refYmd: string): string {
  if (period === 'YTD') return `${refYmd.slice(0, 4)}-01-01`;
  if (period === 'MTD') return `${refYmd.slice(0, 7)}-01`;
  const refDate = utcMidnightOfISTDate(refYmd);
  const dow = istDayOfWeek(refDate); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const mondayOffset = dow === 0 ? 6 : dow - 1;
  return shiftYmd(refYmd, -mondayOffset);
}

/**
 * Finds the baseline snapshot for a window starting at `startYmd` (`YYYY-MM-DD`, IST).
 *
 * Standard financial convention: use the LAST trading day close strictly BEFORE
 * `startYmd` (e.g. Dec 31 prior-year close for YTD, prior month-end close for MTD,
 * prior week's last close before Monday for WTD).
 *
 * Falls back to the first snapshot on or after `startYmd` only when no prior
 * snapshot exists (e.g. inception period).
 *
 * `sortedAsc` must be sorted ascending by date.
 */
export function findBaselineSnapshot<T extends { date: Date | string }>(
  sortedAsc: T[],
  startYmd: string
): T | undefined {
  let prior: T | undefined;
  let firstInOrAfter: T | undefined;

  for (const row of sortedAsc) {
    const ymd = todayISTYmd(new Date(row.date));
    if (ymd < startYmd) {
      prior = row;
    } else if (!firstInOrAfter) {
      firstInOrAfter = row;
      break;
    }
  }

  return prior ?? firstInOrAfter;
}

/**
 * Computes percentage return from `baselineNav` to `latestNav`.
 * Returns `0` when inputs are missing or non-positive.
 */
export function computePeriodReturnPct(
  latestNav: number | null | undefined,
  baselineNav: number | null | undefined
): number {
  if (latestNav == null || baselineNav == null || baselineNav <= 0) {
    return 0;
  }
  return ((latestNav / baselineNav) - 1) * 100;
}

/**
 * Convenience helper to compute WTD, MTD, or YTD return (%) from ascending daily snapshots,
 * anchored to the IST date of the latest snapshot (or `refDate` if provided).
 */
export function computeCalendarPeriodReturnPct<
  T extends { date: Date | string; portfolioNAV: number }
>(
  sortedAsc: T[],
  period: CalendarPeriod,
  refDate?: Date | string
): number {
  const latest = sortedAsc[sortedAsc.length - 1];
  if (!latest) return 0;
  const refYmd = todayISTYmd(new Date(refDate ?? latest.date));
  const startYmd = getPeriodStartYmd(period, refYmd);
  const baseline = findBaselineSnapshot(sortedAsc, startYmd);
  return computePeriodReturnPct(latest.portfolioNAV, baseline?.portfolioNAV);
}
