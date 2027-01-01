import 'server-only';
import { chunkArray, prisma } from './db';
import { liveMood, type MoodReading, type MoodSnapshot } from './live-mood';
import { marketMood, MOOD_HISTORY_SIZE } from './market-mood';
import { getMarketStatus } from './market-holidays-cache';
import { resolveLastTradingDay } from './screener/dates';
import { todayISTYmd } from './tz';
import type { OHLC } from './upstox/types';
import { logger } from './logger';

const log = logger.scope('LiveMMI');
const PREFIX = 'mmi.inputs.v2.';
const LATEST = 'mmi_provisional_v2';
const LEASE = 'mmi_refresh_v2';
const MINUTE = 60_000;

let session: { open: boolean; until: number } | undefined;
export async function moodSessionOpen() {
  const now = Date.now();
  if (session && now < session.until) return session.open;
  const status = await getMarketStatus();
  const boundary = status.isOpen ? status.closeTime : status.nextOpen;
  session = { open: status.isOpen, until: Math.min(now + 30_000, boundary?.getTime() ?? Infinity) };
  return status.isOpen;
}

export async function latestMood() {
  const row = await prisma.appConfig.findUnique({ where: { key: LATEST } });
  const reading: MoodReading | null = row && JSON.parse(row.value);
  return reading?.date === todayISTYmd() ? reading : null;
}

let cached: { day: string; snapshot: MoodSnapshot } | undefined;

export async function saveMoodSnapshot({ date, stocks, history, closes, prevClose, prevEwmaVar }: MoodSnapshot) {
  const confirmed = marketMood(history, date);
  if (confirmed?.date !== date || stocks.length < 500 || closes.length < 21) {
    throw new Error('Incomplete daily MMI inputs for ' + date);
  }
  const prior = await latestMood();
  if (prior?.date === date) log.info('Close comparison', { date, provisional: prior.score, confirmed: confirmed.score });
  const chunks = chunkArray(stocks, 400);
  const metadata = {
    date, closes: closes.slice(-21), count: stocks.length,
    ...(prevClose !== undefined ? { prevClose } : {}),
    ...(prevEwmaVar !== undefined ? { prevEwmaVar } : {}),
    history: history.filter(h => h.date <= date && h.totalStocks >= 500 &&
      Number.isFinite(h.netNhNl52w) && Number.isFinite(h.niftyVolEwma94))
      .sort((a, b) => a.date.localeCompare(b.date)).slice(-MOOD_HISTORY_SIZE),
  };
  const rows = [JSON.stringify(metadata), ...chunks.map(chunk => JSON.stringify(chunk))];
  // Replace the previous session atomically. A reader never sees mixed chunks.
  await prisma.$transaction([
    prisma.appConfig.deleteMany({ where: { key: { startsWith: PREFIX } } }),
    prisma.appConfig.createMany({ data: rows.map((value, i) => ({ key: PREFIX + date + '_' + i, value })) }),
    prisma.appConfig.upsert({ where: { key: LEASE }, create: { key: LEASE, value: '0' }, update: { value: '0' } }),
  ]);
  cached = undefined;
  nextRefresh = 0;
}

// New installations have no refresh lease until the first snapshot is saved.
// Only one server may build it. Allow a retry after a failed or timed-out job.
export async function prepareFirstMoodSnapshot() {
  if (await prisma.appConfig.findUnique({ where: { key: LEASE } })) return;
  const key = 'mmi.bootstrap.v1';
  await prisma.appConfig.upsert({ where: { key }, create: { key, value: '0' }, update: {} });
  const claim = await prisma.appConfig.updateMany({
    where: { key, value: { lte: String(Date.now() - 5 * MINUTE) } },
    data: { value: String(Date.now()) },
  });
  if (!claim.count || !(await moodSessionOpen())) return;
  log.info('Preparing first snapshot from previous close');
  const { bootstrapMoodInputs } = await import('./screener/pipeline');
  const result = await bootstrapMoodInputs(await resolveLastTradingDay(true));
  log.info('Prepared first snapshot', result);
}

async function snapshotForToday(): Promise<MoodSnapshot | null> {
  const day = todayISTYmd();
  if (cached?.day === day) return cached.snapshot;
  const date = await resolveLastTradingDay(true);
  const rows = await prisma.appConfig.findMany({
    where: { key: { startsWith: PREFIX + date + '_' } }, orderBy: { key: 'asc' },
  });
  if (!rows.length) return null;
  const { count, ...meta } = JSON.parse(rows[0].value);
  const stocks = rows.slice(1).flatMap(r => JSON.parse(r.value));
  if (meta.date !== date || stocks.length !== count) return null;
  const snapshot = { ...meta, stocks };
  cached = { day, snapshot };
  return snapshot;
}

let nextRefresh = 0;
let pending: Promise<MoodReading | null> | undefined;
async function calculate(quotes: Map<string, OHLC>, asOf: number) {
  const start = Date.now();
  const minute = Math.floor(asOf / MINUTE) * MINUTE;
  // Atomic compare-and-set across serverless instances. The lease expires even on failure.
  const claim = await prisma.appConfig.updateMany({
    where: { key: LEASE, value: { lte: String(minute - MINUTE) } }, data: { value: String(minute) },
  });
  if (!claim.count) {
    const prior = await latestMood();
    return prior?.asOf && prior.asOf >= minute ? prior : null;
  }
  const snapshot = await snapshotForToday();
  if (!snapshot) {
    log.warn('Missing inputs for previous session');
    return null;
  }
  const reading = liveMood(snapshot, quotes, asOf, Date.now());
  if (!(await moodSessionOpen())) return null;
  if (!reading) {
    log.warn('Skipped incomplete MMI snapshot', { eligible: snapshot.stocks.length,
      matched: snapshot.stocks.filter(s => quotes.has(s.key)).length,
      nifty: quotes.get('NSE_INDEX|Nifty 50')?.ts });
    const prior = await latestMood();
    if (!prior?.asOf || prior.asOf >= asOf) return null;
    const delayed: MoodReading = { ...prior, status: 'delayed' };
    await prisma.appConfig.updateMany({
      where: { key: LATEST, value: JSON.stringify(prior) }, data: { value: JSON.stringify(delayed) },
    });
    return delayed;
  }
  const value = JSON.stringify(reading);
  await prisma.appConfig.upsert({ where: { key: LATEST }, create: { key: LATEST, value }, update: { value } });
  log.info('Updated', { stocks: reading.stocks, eligible: snapshot.stocks.length, ms: Date.now() - start });
  return reading;
}

export async function refreshMood(quotes: Map<string, OHLC>, asOf: number) {
  if (pending) return pending;
  if (Date.now() < nextRefresh) return null;
  nextRefresh = (Math.floor(asOf / MINUTE) + 1) * MINUTE;
  pending = calculate(quotes, asOf).catch(error => {
    log.warn('Live MMI unavailable', error);
    return null;
  }).finally(() => { pending = undefined; });
  return pending;
}
