// node --test scripts/test-page-data.cjs
// Exercise the real Prisma filters in a disposable SQLite database. No broker or cloud services.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
require('tsx/cjs');

test('history, trade paging and corporate action recovery', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'alpha-history-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.DATABASE_URL = 'file:' + join(dir, 'fixture.db');
  delete process.env.TURSO_AUTH_TOKEN;
  const cli = join(__dirname, '..', 'node_modules', 'prisma', 'build', 'index.js');
  const sql = execFileSync(process.execPath, [cli, 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema.prisma', '--script']);
  execFileSync(process.execPath, [cli, 'db', 'execute', '--stdin'], { input: sql });

  function stub(path, exports) {
    const id = require.resolve(path);
    require.cache[id] = { id, filename: id, loaded: true, exports };
  }
  stub('server-only', {});
  stub('next/cache', { unstable_cache: fn => fn, revalidateTag() {}, revalidatePath() {} });
  let recalculate = 0;
  stub('../src/lib/finance/index.ts', {
    async recalculatePortfolioHistory() {
      if (++recalculate === 1) throw new Error('interrupted');
    },
  });
  for (const name of ['upstox-client', 'instrument-service', 'amfi/index', 'nse-api', 'jobs', 'import-service', 'config', 'exits', 'dividends']) {
    stub('../src/lib/' + name + '.ts', {});
  }
  const { prisma } = require('../src/lib/db.ts');
  t.after(() => prisma.$disconnect());
  const { fetchTransactions } = require('../src/app/actions/queries.ts');
  const { getDailySnapshots } = require('../src/app/actions/snapshots.ts');
  const { addCorporateAction } = require('../src/app/actions.ts');
  const { getDatabaseData } = require('../src/app/actions/db.ts');
  const { todayISTYmd } = require('../src/lib/tz.ts');

  await t.test('bad actions never write and retry reuses the saved transaction', async () => {
    const action = { date: '2025-02-01', symbol: 'AAA', type: 'SPLIT', ratio: '2' };
    for (const ratio of ['', '0', '-2', '2x', 'Infinity']) {
      await assert.rejects(addCorporateAction({ ...action, ratio }), /Invalid/);
    }
    assert.equal(await prisma.transaction.count(), 0);
    await assert.rejects(addCorporateAction(action), /interrupted/);
    await addCorporateAction({ ...action, ratio: '2.00' });
    assert.equal(await prisma.transaction.count(), 1);
    assert.equal(recalculate, 2);
  });

  await t.test('pages never split a day, even across midnight and oversized groups', async () => {
    for (const [date, count] of [['2025-01-04T00:00Z', 160], ['2025-01-03T00:00Z', 175],
      ['2025-01-02T19:00Z', 100], ['2025-01-02T18:29Z', 250], ['2025-01-01T00:00Z', 5]]) {
      await prisma.transaction.createMany({ data: Array.from({ length: count }, () =>
        ({ date: new Date(date), quantity: 1, price: 10, symbol: 'ABC', type: 'BUY' })) });
    }
    const ids = new Set();
    const days = new Set();
    let cursor;
    do {
      const page = await fetchTransactions('ab', cursor);
      for (const day of new Set(page.rows.map(row => todayISTYmd(row.date)))) {
        assert.ok(!days.has(day));
        days.add(day);
      }
      for (const row of page.rows) ids.add(row.id);
      cursor = page.next;
    } while (cursor);
    assert.equal(ids.size, 690);
    assert.equal(days.size, 4);
    assert.equal((await fetchTransactions('AAA')).rows.length, 0);
    assert.equal((await fetchTransactions('absent')).rows.length, 0);
  });

  await t.test('global sorting, zero days and nulls survive page boundaries', async () => {
    await prisma.dailyPortfolioSnapshot.createMany({ data: Array.from({ length: 135 }, (_, i) => ({
      date: new Date(Date.UTC(2025, 0, i + 1)), totalEquity: 100, investedCapital: 100,
      portfolioNAV: 100, units: 1, dailyReturn: i === 0 ? 0 : 0.01, dailyPnL: i === 1 ? null : i,
    })) });
    const first = await getDailySnapshots(0, 'dailyPnL', 'desc');
    const last = await getDailySnapshots(first.next, 'dailyPnL', 'desc');
    assert.equal(first.rows[0].dailyPnL, 134);
    assert.equal(last.rows.length, 34);
    assert.equal(last.rows.at(-1).dailyPnL, null);
    assert.equal((await getDailySnapshots(100, 'date', 'desc', true)).rows.length, 35);
  });

  await t.test('database viewer enforces its list and returns stable pages', async () => {
    const a = await getDatabaseData('Transaction', 1, 10);
    const b = await getDatabaseData('Transaction', 2, 10);
    assert.ok(a.data.at(-1).id > b.data[0].id);
    await assert.rejects(getDatabaseData('UpstoxToken'));
    await assert.rejects(getDatabaseData('Transaction', 1, 101));
  });
});
