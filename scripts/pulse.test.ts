import assert from 'node:assert/strict';
import test from 'node:test';
import { projectDashboard, projectLive, projectMarket } from '../src/lib/pulse/projections';
import { destination } from '../src/lib/pulse/routes';
import { openDraft, readDraft, saveDraft, clearDraft } from '../src/lib/pulse/draft';

const positions = (scale: number) => [
  { symbol: 'TWO', quantity: 11 * scale, invested: 999 * scale },
  { symbol: 'ONE', quantity: 3 * scale, invested: 777 * scale },
];
const prices = new Map([
  ['ONE', { price: 110, previousClose: 100 }],
  ['TWO', { price: 90, previousClose: 100 }],
]);

test('Live preserves weights and market moves without revealing position sizes', () => {
  const live = projectLive(positions(1), prices, 'OPEN');
  assert.deepEqual(live, projectLive(positions(100), prices, 'OPEN'));
  assert.deepEqual(live, {
    marketStatus: 'OPEN',
    advances: 1,
    declines: 1,
    holdings: [
      { symbol: 'ONE', price: 110, change: 10, changePercent: 10, weightPercent: 25 },
      { symbol: 'TWO', price: 90, change: -10, changePercent: -10, weightPercent: 75 },
    ],
  });
});

test('Incomplete quotes never substitute cost or redistribute weights', () => {
  for (const price of [0, -1, NaN, Infinity, undefined]) {
    const partial = new Map(prices);
    if (price === undefined) partial.delete('ONE');
    else partial.set('ONE', { price, previousClose: 100 });
    const { holdings } = projectLive(positions(1), partial, 'CLOSED');
    assert.deepEqual(holdings[0], {
      symbol: 'ONE',
      price: null,
      change: null,
      changePercent: null,
      weightPercent: null,
    });
    assert.equal(holdings[1].weightPercent, null);
  }
  assert.ok(projectLive(positions(0), prices, 'OPEN').holdings.every((row) => row.weightPercent === null));
});

test('Dashboard rebases each series independently and discards absolute capital and P&L', () => {
  function history(scale: number) {
    const first = {
      date: new Date('2024-02-29T00:00:00Z'),
      portfolioNAV: 400 * scale,
      niftyNAV: 20000,
      nifty500Momentum50NAV: null,
      niftyMidcap100NAV: 10,
      niftySmallcap250NAV: 20,
      niftyMicrocap250NAV: 30,
      dailyReturn: 0.01,
      drawdown: -0.02,
      xirr: null,
      cagr: 0.25,
      totalEquity: 123456 * scale,
      dailyPnL: 123 * scale,
    };
    return projectDashboard([
      first,
      { ...first, date: new Date('2024-03-01T00:00:00Z'), portfolioNAV: 500 * scale, nifty500Momentum50NAV: 4567 },
    ]);
  }
  const rows = history(1);
  assert.deepEqual(rows, history(100));
  assert.deepEqual(rows[0], {
    date: '2024-02-29',
    portfolio: 100,
    nifty: 100,
    momentum: null,
    midcap: 100,
    smallcap: 100,
    microcap: 100,
    returnPercent: 1,
    drawdownPercent: -2,
    xirrPercent: null,
    cagrPercent: 25,
  });
  assert.equal(rows[1].portfolio, 125);
  assert.equal(rows[1].momentum, 100);
});

test('Market drops broker status and nested identifiers', () => {
  const quote = { symbol: 'ONE', name: 'One', lastPrice: 100, change: 0, changePercent: 0 };
  const full = {
    ...quote,
    instrumentKey: 'internal',
    open: 100,
    high: 100,
    low: 100,
    prevClose: 100,
    volume: 10,
    weight: 1,
    quantity: 12,
  };
  const breadth = { advancing: 0, declining: 0, unchanged: 1 };
  const market = projectMarket(
    {
      indexName: 'Test',
      indexValue: 500,
      indexChange: 0,
      indexChangePercent: 0,
      ...breadth,
      constituents: [full],
      topGainers: [full],
      topLosers: [],
      lastUpdated: '',
      tokenStatus: { hasToken: false, message: 'internal' },
    },
    new Map([
      ['ONE', 'Energy'],
      ['UNLISTED', 'Other'],
    ])
  );
  assert.deepEqual(market, {
    sectors: [{ name: 'Energy', count: 1, meanPercent: 0 }],
    name: 'Test',
    value: 500,
    change: 0,
    changePercent: 0,
    ...breadth,
    constituents: [quote],
  });
});

test('Only owner pages are eligible return destinations', () => {
  for (const path of ['/portfolio?rebalance=1', '/stock/M%26M', '/live/full', '/daily', '/settings']) {
    assert.equal(destination(path), path);
  }
  for (const bad of [
    null,
    '//example.org',
    '/\\example.org',
    'javascript:alert(1)',
    '/pulse',
    '/api/access',
    '/stock/..',
    '/stock/%2e%2e',
    '/stock/%2F',
  ]) {
    assert.equal(destination(bad), null);
  }
});

test('Local drafts migrate after authentication, round trip and respect reset during save', async () => {
  const storage = new Map([['rebalance-draft-v2', 'synthetic private details']]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
  });
  try {
    const key = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
    await openDraft(key);
    assert.equal(storage.has('rebalance-draft-v2'), false);
    assert.ok(!storage.get('rebalance-draft-v3')!.includes('synthetic private details'));
    await openDraft(key);
    assert.equal(readDraft(), 'synthetic private details');
    await Promise.all([saveDraft('a'), saveDraft('b')]);
    await openDraft(key);
    assert.equal(readDraft(), 'b');
    const pending = saveDraft('c');
    clearDraft();
    await pending;
    assert.equal(storage.size, 0);
    assert.equal(readDraft(), null);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
