import { istDayOfWeek, todayISTYmd } from './tz';
import type { MarketTiming, UpstoxExchangeStatus } from './upstox/types';

export const NSE_FALLBACK_CLOSE = '15:45';
export const snapshotReadyAt = (close: Date) => new Date(close.getTime() + 15 * 60_000);

export function fallbackTiming(date: string): MarketTiming {
  return {
    exchange: 'NSE',
    start_time: Date.parse(`${date}T09:15:00+05:30`),
    end_time: Date.parse(`${date}T${NSE_FALLBACK_CLOSE}:00+05:30`),
  };
}

export function resolveSession(now: Date, timings: MarketTiming[] | null, exchange: UpstoxExchangeStatus | null) {
  const today = todayISTYmd(now);
  const day = istDayOfWeek(now);
  // A successful response without NSE means closed. Only outages use weekday hours.
  const sessions = (timings ?? (day > 0 && day < 6 ? [fallbackTiming(today)] : []))
    .filter(t => t.exchange === 'NSE' && t.end_time > t.start_time)
    .sort((a, b) => a.start_time - b.start_time);
  const time = now.getTime();
  const current = sessions.some(t => t.start_time <= time && time < t.end_time);
  const next = sessions.find(t => time < t.start_time);
  const last = sessions.at(-1);
  const fresh = (stamp?: number) => stamp != null && stamp <= time && todayISTYmd(new Date(stamp)) === today;
  const status = fresh(exchange?.last_updated) ? exchange?.status : undefined;
  const cas = exchange?.cas_eligible_status;
  const casStatus = fresh(cas?.last_updated) ? cas?.status : undefined;
  const isCAS = current && (casStatus === 'CAS_LM_START' || casStatus === 'CAS_M_STOP');
  const closed = status === 'NORMAL_CLOSE' || status === 'CLOSING_END' || status === 'SUNSET';
  const isOpen = current && (isCAS || !closed);
  const isPreOpen = !isOpen && !!next && (status === 'PRE_OPEN_START' ||
    (!status && time >= next.start_time - 15 * 60_000));
  return {
    timings: sessions, isOpen, isPreOpen, isCAS, casStatus,
    nextOpen: !current && next ? new Date(next.start_time) : undefined,
    closeTime: last ? new Date(last.end_time) : undefined,
    fallback: timings === null,
    reason: !last ? 'Market Holiday/Weekend' : isCAS ? `Closing Auction Session (${casStatus})`
      : isOpen ? 'Market is Live' : isPreOpen ? 'Pre-open' : 'Market Closed',
  };
}
