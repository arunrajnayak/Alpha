// Run with node --test scripts/test-live-data.cjs. Use real dashboard logic
// with a simulated session, bounded reads and no external services.
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');

function stub(path, exports) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}

const instrument = 'NSE_EQ|INE002A01018';
const fallback = [];
const position = { symbol: 'TEST', quantity: 2, invested: 150 };
const index = { name: 'Nifty 50', symbol: 'NSE_INDEX|Nifty 50', currentPrice: 21000, percentChange: 1 };
let marketOpen = true;
let reads = 0;
let priceCalls = 0;
let historyReads = 0;
let indexReads = 0;
let batches = [];
const gate = Promise.withResolvers();

stub('server-only', {});
stub('next/cache', { unstable_cache: fn => fn });
stub('../src/lib/db.ts', {
  chunkArray: a => [a],
  prisma: {
    screenerPrice: { async findMany({ where, select }) {
      if (select.volume) return [{ symbol: 'TEST', volume: 42, high: 105, low: 94, open: 95, close: 101 }];
      reads++;
      assert.ok(where.date.gte && where.date.lte);
      return [
        { symbol: 'TEST', instrumentKey: instrument },
        { symbol: 'TEST', instrumentKey: 'NSE_EQ|INE002A01019' },
        { symbol: 'BAD', instrumentKey: 'BAD' },
      ].filter(row => where.symbol.in.includes(row.symbol));
    } },
    intradayPnL: { async findMany() { historyReads++; await gate.promise; return []; } },
    stockATH: { findMany: async () => [] },
    symbolMapping: { findMany: async () => [] },
    sectorMapping: { findMany: async () => [] },
    dailyPortfolioSnapshot: { findFirst: async () => null, aggregate: async () => ({ _max: {} }) },
  },
});
stub('../src/lib/instrument-service.ts', { getInstrumentKeys: async symbols => {
  fallback.push(symbols);
  return new Map(symbols.map(s => [s, 'fallback-' + s]));
} });
stub('../src/lib/finance/index.ts', { getActiveHoldingsSummary: async () => [position] });
stub('../src/lib/amfi', { getAMFICategoriesBatch: async () => new Map() });
stub('../src/lib/market-holidays-cache.ts', {
  getMarketStatus: async () => ({ isOpen: marketOpen }), isTradingHoliday: async () => false,
});
stub('../src/lib/upstox/market-info.ts', { getSpecialTradingDays: async () => new Set() });
stub('../src/lib/upstox/auth.ts', { hasValidToken: async () => true });
stub('../src/lib/upstox-client.ts', { hasValidToken: async () => true });
stub('../src/app/actions/nse.ts', { fetchNseIndices: async () => {
  indexReads++; await gate.promise; return [index];
} });
stub('../src/lib/upstox/client.ts', {
  getLiveQuotes: async keys => {
    batches.push(keys);
    return new Map([
      [instrument, { last_price: 101, previous_close: 99, volume: 42 }],
      ['NSE_INDEX:NIFTY50', { last_price: 21000, previous_close: 20000 }],
    ]);
  },
  getFullQuotes: async () => {
    priceCalls++;
    return new Map([[instrument, { last_price: 101, prev_close_price: 99 }]]);
  },
});

test('uses recent instrument keys, with master fallback only for missing and malformed keys', async () => {
  const { getPortfolioInstrumentKeys } = require('../src/lib/upstox/portfolio-instruments.ts');
  const keys = await getPortfolioInstrumentKeys(['TEST', 'BAD', 'MISSING', 'TEST']);
  assert.equal(keys.get('TEST'), instrument);
  assert.deepEqual(fallback, [['BAD', 'MISSING']]);
  assert.equal(keys.get('MISSING'), 'fallback-MISSING');
  await getPortfolioInstrumentKeys(['TEST']);
  assert.equal(reads, 1);
});

test('price discovery starts while benchmark and chart reads are pending', async () => {
  const { getLiveDashboardData } = require('../src/app/actions/live.ts');
  const full = getLiveDashboardData();
  await new Promise(resolve => setImmediate(resolve));
  try {
    assert.equal(priceCalls, 1);
    assert.equal(historyReads, 1);
    assert.equal(indexReads, 1);
  } finally {
    gate.resolve();
  }
  const result = await full;
  assert.deepEqual(result.indices, [index]);
  assert.deepEqual(result.pnlHistory, []);
  const bootstrap = await getLiveDashboardData(false, false);
  assert.equal(bootstrap.dayGain, 4);
  assert.equal(bootstrap.totalEquity, 202);
  assert.equal(bootstrap.allHoldings[0].avgVolume1m, 42);
  assert.equal(bootstrap.pnlHistory, undefined);
  assert.equal(historyReads, 1);
  assert.equal(indexReads, 1);
});

test('polls holdings and indices together without fetching charts, resyncs outside the session', async () => {
  const { getLivePriceUpdates } = require('../src/app/actions/live-prices.ts');
  batches = [];
  assert.deepEqual(await getLivePriceUpdates(), [
    { symbol: 'TEST', ltp: 101, previousClose: 99, volume: 42 },
    { symbol: index.symbol, ltp: 21000, previousClose: 20000, volume: undefined },
  ]);
  assert.equal(batches.length, 1);
  assert.ok(batches[0].includes(instrument) && batches[0].includes(index.symbol));
  marketOpen = false;
  assert.equal(await getLivePriceUpdates(), null);
  assert.equal(batches.length, 1);
});
