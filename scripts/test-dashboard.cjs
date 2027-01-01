// node --test scripts/test-dashboard.cjs
// Exercise the real Prisma filters in a disposable SQLite database. No broker or cloud services.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
require('tsx/cjs');

test('dashboard summary, quotes and on-demand history', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'alpha-history-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.DATABASE_URL = 'file:' + join(dir, 'fixture.db');
  delete process.env.TURSO_AUTH_TOKEN;
  process.env.USE_UPSTOX = 'true';
  const cli = join(__dirname, '..', 'node_modules', 'prisma', 'build', 'index.js');
  const sql = execFileSync(process.execPath, [cli, 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema.prisma', '--script']);
  execFileSync(process.execPath, [cli, 'db', 'execute', '--stdin'], { input: sql });

  function stub(path, exports) {
    const id = require.resolve(path);
    require.cache[id] = { id, filename: id, loaded: true, exports };
  }
  stub('server-only', {});
  const entries = new Map();
  stub('next/cache', {
    unstable_cache: (fn, [key]) => async (...args) => {
      const id = JSON.stringify([key, args]);
      if (!entries.has(id)) entries.set(id, JSON.stringify(await fn(...args)));
      return JSON.parse(entries.get(id));
    },
  });
  stub('../src/lib/marketHours.ts', { isMarketOpenAsync: async () => true });
  stub('../src/lib/upstox-client.ts', { hasValidToken: async () => true });
  let live = false;
  stub('../src/lib/upstox/portfolio-quotes.ts', {
    getPortfolioQuotes: async () => ({ quotes: new Map(live ? [['ABC', { last_price: 140 }]] : []) }),
  });

  const db = require('../src/lib/db.ts');
  let tradeReads = 0;
  let monthReads = 0;
  const prisma = db.prisma.$extends({
    query: {
      transaction: { findMany({ args, query }) { tradeReads++; return query(args); } },
      monthlyPortfolioSnapshot: { findMany({ args, query }) { monthReads++; return query(args); } },
    },
  });
  stub('../src/lib/db.ts', { ...db, prisma });
  t.after(() => prisma.$disconnect());
  const { fetchDashboardData, fetchDashboardExits, fetchDashboardMonths } = require('../src/app/actions/queries.ts');
  const date = new Date('2025-03-01');
  await prisma.transaction.createMany({ data: [
    { date: new Date('2025-01-01'), symbol: 'XYZ', type: 'BUY', quantity: 10, price: 100 },
    { date: new Date('2025-01-02'), symbol: 'XYZ', type: 'SPLIT', quantity: 0, price: 0, splitRatio: 2 },
    { date: new Date('2025-02-01'), symbol: 'XYZ', type: 'SELL', quantity: 20, price: 60 },
    { date, symbol: 'ABC', type: 'BUY', quantity: 5, price: 100 },
  ] });
  await prisma.stockHistory.create({ data: { date, symbol: 'ABC', close: 120 } });
  await prisma.monthlyPortfolioSnapshot.create({ data: { date, nav: 120, totalEquity: 600, monthlyReturn: 0.2 } });
  await prisma.dailyPortfolioSnapshot.create({ data: {
    date, portfolioNAV: 120, investedCapital: 500, units: 5, totalEquity: 600,
  } });

  const summary = await fetchDashboardData();
  assert.equal(tradeReads, 1);
  assert.equal(monthReads, 0);
  assert.equal(summary.totalRealizedPnL, 200);
  assert.equal(summary.totalCurrentValue, 600);
  assert.equal(summary.totalUnrealizedPnL, 100);
  assert.equal(summary.usingClose, true);
  assert.equal(summary.portfolioStats.winPercent, 100);
  assert.equal(summary.chartData.length, 1);
  assert.ok(!('exits' in summary || 'monthlySnapshots' in summary));
  const exits = await fetchDashboardExits();
  assert.equal(exits.length, 1);
  assert.equal(exits[0].gainLoss, 200);
  assert.equal(exits[0].buyPrice, 50);
  assert.equal((await fetchDashboardMonths())[0].monthlyReturn, 0.2);

  live = true;
  for (const key of entries.keys()) if (key.includes('dashboard-quotes')) entries.delete(key);
  const updated = await fetchDashboardData();
  assert.equal(tradeReads, 1);
  assert.equal(updated.usingClose, false);
  assert.equal(updated.totalCurrentValue, 700);
  assert.equal(updated.totalUnrealizedPnL, 200);
  assert.equal(updated.holdings[0].pnlPercent, 40);
  assert.equal(updated.totalRealizedPnL, summary.totalRealizedPnL);
});

test('sampling preserves chronological endpoints and extrema across series', () => {
  const { sampleExtrema } = require('../src/lib/sample-extrema.ts');
  const rows = Array.from({ length: 1250 }, (_, i) => ({
    i, nav: i === 333 ? -100 : i, index: i === 334 ? 2000 : i % 2 ? null : i,
  }));
  const result = sampleExtrema(rows, ['nav', 'index'], 390);
  assert.ok(result.length <= 195);
  for (const i of [0, 333, 334, 1249]) assert.ok(result.includes(rows[i]));
  assert.ok(result.every((row, i) => !i || result[i - 1].i < row.i));
  assert.equal(sampleExtrema(result, ['nav'], 800), result);
});
