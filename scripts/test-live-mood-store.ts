// Run with node --conditions=react-server --import tsx --test scripts/test-live-mood-store.ts
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ewmaVolatilityState, NIFTY_KEY, rollingStock } from '../src/lib/live-mood';
import { todayISTYmd } from '../src/lib/tz';

test('shared MMI survives a cold start, deduplicates requests and hands off to daily history', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'alpha-mmi-'));
  process.env.DATABASE_URL = 'file:' + join(dir, 'test.db');
  const { prisma } = await import('../src/lib/db');
  t.after(async () => {
    await prisma.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });
  await prisma.$executeRawUnsafe('CREATE TABLE AppConfig (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt DATETIME NOT NULL)');
  const now = Date.now();
  const today = todayISTYmd();
  const date = todayISTYmd(new Date(now - 86400000));
  let open = true;
  // Stub exchange calls only. The storage, lease and calculation use the real adapter.
  const dates = require.resolve('../src/lib/screener/dates');
  const calendar = require.resolve('../src/lib/market-holidays-cache');
  for (const [id, overrides] of [
    [dates, { resolveLastTradingDay: async () => date }],
    [calendar, { getMarketStatus: async () => ({ isOpen: open }) }],
  ] as const) {
    const original = require(id);
    require.cache[id]!.exports = { ...original, ...overrides };
  }
  const storeId = require.resolve('../src/lib/live-mood-store');
  const freshStore = (): typeof import('../src/lib/live-mood-store') => {
    delete require.cache[storeId];
    return require(storeId);
  };
  const store = freshStore();
  const history = Array.from({ length: 260 }, (_, i) => ({
    date: todayISTYmd(new Date(now - (260 - i) * 86400000)), totalStocks: 900,
    pctAbove20Dma: 50, pctAbove50Dma: 50, pctAbove100Dma: 50, pctAbove200Dma: 50,
    pctNearAth10: 10, pctNearAth20: 20, pctNearAth30: 30, netNhNl52w: 10, niftyVolEwma94: 15,
  }));
  const base = rollingStock('x', Array(251).fill({ high: 110, low: 90, close: 100 }));
  const stocks = Array.from({ length: 900 }, (_, i) => ({ ...base, key: String(i) }));
  const closes = Array.from({ length: 21 }, (_, i) => 20000 + i);
  const ewma = ewmaVolatilityState(closes)!;
  const snapshot = { date, history, stocks, closes, prevClose: ewma.prevClose, prevEwmaVar: ewma.variance };
  await store.saveMoodSnapshot(snapshot);
  await store.saveMoodSnapshot(snapshot);
  const quotes = new Map(stocks.map(s => [s.key, { open: 100, close: 104, high: 105, low: 99, ts: now }]));
  quotes.set(NIFTY_KEY, { open: 20020, high: 20050, low: 20000, close: 20030, ts: now });
  const [a, b] = await Promise.all([store.refreshMood(quotes, now), store.refreshMood(quotes, now)]);
  assert.equal(a?.status, 'live');
  assert.deepEqual(a, b);
  const second = freshStore();
  assert.deepEqual(await second.latestMood(), a);
  assert.deepEqual(await second.refreshMood(new Map(), now), a);
  open = false;
  freshStore();
  const breadth = require.resolve('../src/app/actions/market-breadth');
  require(breadth);
  require.cache[breadth]!.exports = { fetchMarketHealthHistory: async () => ({ history }) };
  const { fetchMarketMood } = require('../src/app/actions/market-mood');
  assert.equal((await fetchMarketMood()).status, 'awaiting');
  history.push({ ...history[0], date: today });
  await prisma.appConfig.create({ data: { key: 'market_health_history_daily', value: JSON.stringify(history) } });
  const final = await fetchMarketMood();
  assert.equal(final.status, 'confirmed');
  assert.equal(final.date, today);
  assert.equal(final.asOf, undefined);
});

test('exchange hours exclude pre-open and holidays and include scheduled weekend trading', async t => {
  const upstream = require.resolve('../src/lib/upstox-client');
  const calendar = require.resolve('../src/lib/market-holidays-cache');
  const store = require.resolve('../src/lib/live-mood-store');
  const at = (date: string, time: string) => Date.parse(date + 'T' + time + ':00+05:30');
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-01-23', '09:10') });
  require(upstream);
  require.cache[upstream]!.exports = {
    hasValidToken: async () => true,
    getExchangeStatus: async () => ({}),
    getMarketHolidays: async () => [
      { date: '2026-01-26', holiday_type: 'TRADING_HOLIDAY', closed_exchanges: ['NSE'] },
    ],
    getMarketTimings: async (date: string) => date === '2026-01-25'
      ? [{ exchange: 'NSE', start_time: at(date, '11:00'), end_time: at(date, '12:00') }] : [],
  };
  delete require.cache[calendar];
  delete require.cache[store];
  const { moodSessionOpen } = require(store);
  for (const [date, time, expected] of [
    ['2026-01-23', '09:10', false],
    ['2026-01-23', '09:15', true],
    ['2026-01-23', '15:40', false],
    ['2026-01-24', '11:15', false],
    ['2026-01-25', '11:15', true],
    ['2026-01-25', '12:00', false],
    ['2026-01-26', '11:15', false],
  ] as const) {
    t.mock.timers.setTime(at(date, time));
    assert.equal(await moodSessionOpen(), expected, date + ' ' + time);
  }
});
