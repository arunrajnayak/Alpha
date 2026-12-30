import assert from 'node:assert/strict';
import test from 'node:test';
import { readImportResult } from '../src/lib/import-stream';
import { validateTradebook } from '../src/lib/tradeValidation';

const csv = 'symbol,trade_date,trade_type,quantity,price,trade_id\nDEMO,2025-03-03,buy,10,100,A';

test('malformed trades never turn into sells or partial uploads', () => {
  for (const row of [
    'DEMO,2025-02-29,sell,1,100,B',
    'DEMO,2025-03-03,unknown,1,100,B',
    'DEMO,2025-03-03,buy,1x,100,B',
    'DEMO,2025-03-03,buy,1,,B',
  ]) {
    const result = validateTradebook(csv + '\n' + row);
    assert.equal(result.success, false);
    assert.deepEqual(result.trades, []);
    assert.match(result.error!, /Row 3/);
  }
});

test('Indian and ISO dates group on the same market day', () => {
  const result = validateTradebook(csv + '\nDEMO,03/03/2025,buy,5,160,B');
  assert.equal(result.summary.totalBuys, 1);
  assert.equal(result.summary.totalValue, 1800);
  assert.equal(result.trades[1].date, '2025-03-03T00:00:00.000Z');
});

function events(...parts: string[]) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
      controller.close();
    },
  });
  return readImportResult(stream, () => {});
}
const saved = 'data: {"committed":true,"count":2}\n\n';
const failed = 'data: {"error":"failed"}\n\n';
test('unconfirmed imports fail, including truncated progress streams', async () => {
  await assert.rejects(events(failed));
  await assert.rejects(events('data: {"progress":10}\n\n'));
});
test('post-commit errors and disconnects do not invite a duplicate submission', async () => {
  for (const ending of ['', failed, 'data: {"incomplete"']) {
    assert.deepEqual(await events(saved, ending), { count: 2, refreshed: false });
  }
});
test('stream decoder accepts split events and a final message without a newline', async () => {
  assert.deepEqual(await events(saved, 'data: {"do', 'ne":true}'), { count: 2, refreshed: true });
});
