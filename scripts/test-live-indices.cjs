// Run with node --test scripts/test-live-indices.cjs. All quote calls are local fixtures.
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');

const auth = require.resolve('../src/lib/upstox/auth.ts');
require.cache[auth] = { id: auth, filename: auth, loaded: true, exports: { getAccessToken: async () => 'fixture' } };
const { getIndexQuotes, INDEX_KEYS } = require('../src/lib/upstox/client.ts');
const { applyIndexTicks } = require('../src/lib/upstox/indices.ts');
const key = INDEX_KEYS['Nifty 50'];
const nifty = { name: 'Nifty 50', symbol: key, currentPrice: 25125, percentChange: 0.5 };

test('normalizes Nifty keys without matching Nifty Next 50 or making another request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {
    'NSE_INDEX:NIFTY NEXT 50': { last_price: 50000, cp: 49000 },
    'NSE_INDEX:NIFTY50': { instrument_token: 'NSE_INDEX|NIFTY 50', last_price: 25125, cp: 25000 },
  }}));
  const indices = await getIndexQuotes();
  assert.deepEqual(indices.find(index => index.name === nifty.name), nifty);
  assert.equal(indices.length, 2);
  assert.equal(fetch.mock.callCount(), 1);
});

test('recovers an omitted benchmark from a single full quote and retains the other indices', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/ltp')) return Response.json({ data: {
      'NSE_INDEX:Nifty Next 50': { last_price: 50000, cp: 49000 },
    }});
    assert.equal(searchParams.get('instrument_key'), key);
    return Response.json({ data: { [key]: { last_price: 25125, prev_close_price: 25000 } } });
  });
  const indices = await getIndexQuotes();
  assert.deepEqual(indices[0], nifty);
  assert.equal(indices[1].name, 'Nifty Next 50');
  assert.equal(fetch.mock.callCount(), 2);
});

test('the stream can create a missing index, update it once, and ignore bad prices', () => {
  const tick = { ltp: 25125, previousClose: 25000 };
  const first = applyIndexTicks([], new Map([['Nifty 50', tick]]));
  assert.deepEqual(first, [nifty]);
  const second = applyIndexTicks(first, new Map([[key, { ...tick, ltp: 24750 }]]));
  assert.deepEqual(second, [{ ...nifty, currentPrice: 24750, percentChange: -1 }]);
  assert.deepEqual(applyIndexTicks(second, new Map([[key, { ...tick, ltp: 0 }]])), second);
  assert.deepEqual(first, [nifty]);
});
