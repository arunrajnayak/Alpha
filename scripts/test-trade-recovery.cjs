// Exercise the real server actions without a database, broker, or Next server.
const assert = require('node:assert/strict');
const { build } = require('esbuild');

async function run() {
  let writes = 0;
  let rejectWrite = false;
  let failRebuild = false;
  const dates = [];
  const oldDate = new Date('2025-01-01');
  const data = { symbol: 'TEST', type: 'BUY', date: new Date('2025-02-01'), quantity: 4, price: 25 };
  function write() {
    if (rejectWrite) throw Error('rejected');
    writes++;
  }
  function rebuild(date) {
    dates.push(date);
    if (failRebuild) throw Error('rebuild');
  }
  const mocks = {
    '@/lib/db': { prisma: { transaction: {
      create: write, update: write, delete: write, findUnique: () => ({ date: oldDate }),
    } } },
    '@/lib/logger': { logger: { scope: () => ({ error() {} }) } },
    '@/lib/finance': { recalculatePortfolioHistory: rebuild },
    'next/cache': { revalidatePath() {}, revalidateTag() {}, unstable_cache: fn => fn },
    '@/lib/import-service': { ingestZerodhaTradesWithProgress(form, progress, commit) {
      write();
      commit();
      rebuild();
      return { count: 1 };
    } },
  };
  const result = await build({
    entryPoints: ['src/app/actions.ts'], bundle: true, platform: 'node', write: false, format: 'cjs',
    plugins: [{ name: 'fixtures', setup(builder) {
      builder.onResolve({ filter: /^(@\/|next\/)/ }, args => ({ path: args.path, external: true }));
    } }],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, name => mocks[name] ?? {});
  const actions = mod.exports;
  for (const [submit, from] of [
    [() => actions.addTransaction(data), data.date],
    [() => actions.updateTransaction(1, data), oldDate],
    [() => actions.deleteTransaction(1), oldDate],
    [() => actions.processZerodhaUpload(new FormData()), undefined],
  ]) {
    const previous = writes;
    const calculations = dates.length;
    rejectWrite = true;
    assert.equal((await submit()).status, 'rejected');
    assert.equal(writes, previous);
    assert.equal(dates.length, calculations);
    rejectWrite = false;
    failRebuild = true;
    assert.equal((await submit()).status, 'recalculate');
    assert.equal(dates.at(-1), from);
    await assert.rejects(actions.rebuildAfterTrade(), /rebuild/);
    failRebuild = false;
    await actions.rebuildAfterTrade();
    assert.equal(dates.at(-1), undefined);
    assert.equal(writes, previous + 1);
    assert.equal((await submit()).status, 'saved');
    assert.equal(writes, previous + 2);
  }
  console.log('Verified add, update, delete and upload recovery without duplicate writes');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
