// Run with node --test scripts/test-portfolio-quotes.cjs from the repository root.
// Isolate the server module from credentials, the instrument database and live APIs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');

function stub(modulePath, exports) {
  const id = require.resolve(modulePath);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}

const symbols = ['A', 'B', 'ALIAS'];
const instruments = new Map([['A', 'NSE|1'], ['B', 'NSE|2'], ['ALIAS', 'NSE|1']]);
const requests = [];
stub('server-only', {});
stub('../src/lib/upstox/portfolio-instruments.ts', { getPortfolioInstrumentKeys: async () => instruments });
stub('../src/lib/upstox/client.ts', {
  async getFullQuotes(keys) {
    requests.push(['full', ...keys]);
    return new Map([['NSE|1', {
      last_price: 101,
      indicative_equilibrium_price: 110,
      ohlc: { ts: 12, close: 98 },
    }]]);
  },
  async getLiveQuotes(keys) {
    requests.push(['ltp', ...keys]);
    return new Map(keys.map(key => [key, { last_price: 102, timestamp: 20 }]));
  },
});
const { getPortfolioQuotes } = require('../src/lib/upstox/portfolio-quotes.ts');

test.beforeEach(() => { requests.length = 0; });

test('pre-open uses indicative prices and only requests LTP for missing keys', async () => {
  const result = await getPortfolioQuotes(symbols, { preOpen: true, includeDetails: false });
  assert.deepEqual(requests, [['full', 'NSE|1', 'NSE|2'], ['ltp', 'NSE|2']]);
  assert.equal(result.quotes.get('A').last_price, 110);
  assert.equal(result.quotes.get('ALIAS').last_price, 110);
  assert.equal(result.quotes.get('B').last_price, 102);
  assert.equal(result.latestTradeTime, 20);
});

test('regular contributors use a single deduplicated LTP batch', async () => {
  const result = await getPortfolioQuotes(symbols, { preOpen: false, includeDetails: false });
  assert.deepEqual(requests, [['ltp', 'NSE|1', 'NSE|2']]);
  assert.equal(result.quotes.size, 3);
});

test('historical mode retains OHLC but skips redundant LTP fallback', async () => {
  const result = await getPortfolioQuotes(symbols, { preOpen: false, includeDetails: true, historical: true });
  assert.deepEqual(requests, [['full', 'NSE|1', 'NSE|2']]);
  assert.equal(result.details.get('A').ohlc.close, 98);
  assert.equal(result.quotes.get('A').last_price, 101);
});

test('empty portfolio skips quote requests', async () => {
  await getPortfolioQuotes([], { preOpen: false, includeDetails: true });
  assert.deepEqual(requests, []);
});
