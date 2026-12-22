import { istTimeParts } from '@/lib/tz';
import { resolveSession } from './market-session';

export const isMarketOpen = (date = new Date()): boolean =>
  resolveSession(date, null, null).isOpen;

/**
 * Pre-Open session is 09:00 to 09:15 AM IST on weekdays
 */
export const isPreOpenSession = (date = new Date()): boolean =>
  resolveSession(date, null, null).isPreOpen;

/**
 * True if before 09:00 AM IST (before pre-open starts)
 */
export const isPreMarketClosed = (date = new Date()): boolean => {
  const { hour, minute } = istTimeParts(date);
  const totalMinutes = hour * 60 + minute;
  return totalMinutes < 9 * 60;
};

/**
 * Active trading or pre-open discovery hours
 */
export const isMarketActive = (date = new Date()): boolean => {
  return isMarketOpen(date) || isPreOpenSession(date);
};

