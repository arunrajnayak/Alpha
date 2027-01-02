// Run from the repository root with node --test scripts/test-live-performance.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');

const { formatCurrency, formatNumber } = require('../src/lib/format.ts');

test('reused formatters preserve INR, decimal and precision settings', () => {
  for (const value of [-Infinity, -10000000.123, -0, 0, 1.055, 100000.789, NaN, Infinity]) {
    for (const [minimumFractionDigits, maximumFractionDigits] of [[0, 0], [0, 2], [1, 3], [2, 2], [3, 4]]) {
      const precision = { minimumFractionDigits, maximumFractionDigits };
      const decimal = new Intl.NumberFormat('en-IN', precision);
      const inr = new Intl.NumberFormat('en-IN', { ...precision, style: 'currency', currency: 'INR' });
      assert.equal(formatNumber(value, minimumFractionDigits, maximumFractionDigits), decimal.format(value));
      assert.equal(formatCurrency(value, minimumFractionDigits, maximumFractionDigits), inr.format(value));
    }
  }
});

test('sparkline cache shares symbols across overlapping requests and retries missing data', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-05T05:00:00Z') });
  function stub(path, exports) {
    const id = require.resolve(path);
    const original = require.cache[id];
    require.cache[id] = { id, filename: id, loaded: true, exports };
    t.after(() => {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    });
  }

  stub('../src/lib/upstox/auth.ts', { getAccessToken: async () => 'test' });
  stub('../src/lib/upstox/portfolio-instruments.ts', {
    getPortfolioInstrumentKeys: async symbols => new Map(symbols.map(symbol => [symbol, symbol])),
  });
  stub('../src/lib/finance/index.ts', { getActiveHoldingsSummary: async () => [{ symbol: 'C' }] });
  stub('../src/lib/market-holidays-cache.ts', { isTradingHoliday: async () => false });

  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { candles: [['latest', 0, 0, 0, 105], ['earlier', 0, 0, 0, 100]] } })
  );
  const { GET } = require('../src/app/api/live/sparklines/route.ts');
  async function request(symbols) {
    const response = await GET(new Request('https://example.test/api/live/sparklines?symbols=' + symbols));
    assert.equal(response.status, 200);
    return response.json();
  }

  assert.deepEqual((await request('B,a,A')).sparklines, { A: [100, 105], B: [100, 105] });
  assert.equal((await request('A,B')).cached, true);
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual((await request('')).sparklines, { C: [100, 105] });
  assert.equal(fetch.mock.callCount(), 3);

  const [left, right] = await Promise.all([request('C,D,E'), request('E,F')]);
  assert.deepEqual(Object.keys(left.sparklines), ['C', 'D', 'E']);
  assert.deepEqual(Object.keys(right.sparklines), ['E', 'F']);
  assert.equal(fetch.mock.callCount(), 6);
  assert.ok(fetch.mock.calls.every(call => call.arguments[1].signal instanceof AbortSignal));

  fetch.mock.mockImplementationOnce(async () => new Response('', { status: 429 }));
  assert.deepEqual((await request('C,G')).sparklines, { C: [100, 105] });
  assert.deepEqual((await request('G')).sparklines, { G: [100, 105] });
  assert.equal(fetch.mock.callCount(), 8);
  t.mock.timers.tick(300_000);
  assert.equal((await request('C')).cached, false);
  assert.equal(fetch.mock.callCount(), 9);
});

test('live percentage points and snapshot ratios use the same display scale', () => {
  const { financialFormats, formatReturn } = require('../src/lib/financial-formats.ts');
  assert.equal(formatReturn(-0.0125), '-1.25%');
  assert.equal(formatReturn(null), '—');
  assert.equal(formatReturn(NaN), '—');
  assert.equal(formatReturn(0), '0.00%');
  assert.equal((1.25).toLocaleString('en-IN', financialFormats.percent), '+1.25');
  assert.equal((1234567.8).toLocaleString('en-IN', financialFormats.price), '₹12,34,567.80');
});
