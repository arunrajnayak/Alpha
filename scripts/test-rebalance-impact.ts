import assert from 'node:assert/strict';
import { historyCollector, historyKeys, screenerClose } from '../src/lib/finance/rebalance-prices';
import { test } from 'node:test';
import { calculateImpact, trackRebalances } from '../src/lib/finance/rebalance-impact';
import { buildSplitAdjustedPriceMap, type ResolvedTx } from '../src/lib/finance/contributors-calc';

const start = '2026-01-01',
  feb = '2026-02-15',
  mar = '2026-03-10',
  end = '2026-04-01';
function tx(ymd: string, symbol: string, type: string, quantity: number, price = 100): ResolvedTx {
  return {
    date: new Date(ymd),
    ymd,
    symbol,
    type,
    quantity,
    price,
    newSymbol: null,
    splitRatio: ['SPLIT', 'BONUS'].includes(type) ? quantity : null,
  };
}
const buy = tx('2025-12-01', 'A', 'BUY', 600);
const sell = tx(start, 'A', 'SELL', 600);
const replacement = tx(start, 'C', 'BUY', 600);
const base = [buy, sell, replacement];
const prices = (rows: Record<string, Record<string, number>>) =>
  new Map(Object.entries(rows).map(([date, values]) => [date, new Map(Object.entries(values))]));
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);

test('match each sale independently and include open shares at the latest close', () => {
  const events = trackRebalances(
    [
      ...base,
      tx('2025-12-01', 'B', 'BUY', 400),
      tx(start, 'B', 'SELL', 400),
      tx(start, 'D', 'BUY', 400),
      tx(feb, 'C', 'SELL', 600, 110),
      tx(mar, 'D', 'SELL', 200, 95),
    ],
    end,
  );
  const report = calculateImpact(
    events,
    prices({
      [feb]: { A: 100, B: 110 },
      [mar]: { A: 105, B: 100 },
      [end]: { A: 105, B: 105, D: 102 },
    }),
    [],
    end,
  );
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].complete, false);
  close(report.summary.sold, 2000);
  close(report.summary.open, -600);
  close(report.rows[0].result!.impact, 1400);
  close(report.rows[0].result!.advantage, 0.014);
  assert.equal(report.summary.wins, 0);
});

test('exclude partial exits, top-ups, round trips and sell-only days', () => {
  for (const trades of [
    [buy, sell],
    [buy, tx(start, 'A', 'SELL', 500), replacement],
    [...base, tx(start, 'C', 'SELL', 600)],
    [...base, tx('2025-12-05', 'C', 'BUY', 1)],
  ]) {
    assert.equal(trackRebalances(trades, end).length, 0);
  }
});

test('FIFO top-up survives original lot sale, losses avoided count as wins', () => {
  const events = trackRebalances([...base, tx(feb, 'C', 'BUY', 400), tx(mar, 'C', 'SELL', 600, 98)], end);
  const report = calculateImpact(events, prices({ [mar]: { A: 93 } }), [], end);
  assert.equal(report.rows[0].complete, true);
  assert.equal(report.summary.wins, 1);
  close(report.summary.sold, 3000);
});

test('match only reinvested capital in either direction, aggregate purchase fills', () => {
  for (const qty of [200, 1000]) {
    const events = trackRebalances(
      [buy, sell, tx(start, 'C', 'BUY', qty / 2, 90), tx(start, 'C', 'BUY', qty / 2, 110)],
      end,
    );
    const report = calculateImpact(events, prices({ [end]: { A: 100, C: 110 } }), [], end);
    close(report.summary.open, Math.min(600, qty) * 10);
  }
});

test('a new rebalance can close the previous one, missing prices exclude only affected events', () => {
  const events = trackRebalances([...base, tx(feb, 'C', 'SELL', 600, 110), tx(feb, 'A', 'BUY', 100)], end);
  const report = calculateImpact(events, prices({ [feb]: { A: 110 }, [end]: { A: 115 } }), [], end);
  assert.equal(report.rows.length, 2);
  assert.equal(report.summary.ties, 1);
  assert.equal(report.summary.excluded, 1);
  assert.deepEqual(report.rows[0].missing, ['C · ' + end]);
});

test('splits and bonuses preserve economic exposure in raw and adjusted price histories', () => {
  const actions = [tx(feb, 'C', 'BONUS', 2), tx(mar, 'A', 'SPLIT', 2)];
  const events = trackRebalances([...base, ...actions, tx(mar, 'C', 'SELL', 600, 50)], end);
  for (const before of [50, 100]) {
    const history = [
      ['2026-03-09', before],
      [mar, 50],
      [end, 50],
    ].map(([day, value]) => ({ symbol: 'A', date: new Date(String(day)), close: Number(value) }));
    const map = buildSplitAdjustedPriceMap(history, actions, new Map());
    map.get(end)!.set('C', 55);
    const report = calculateImpact(events, map, actions, end);
    close(report.summary.sold, 0);
    close(report.summary.open, 3000);
  }
});

test('only final-day sales fund a switch and subsequent re-entry creates a distinct event', () => {
  const events = trackRebalances(
    [
      buy,
      tx('2025-12-15', 'A', 'SELL', 400, 75),
      tx(start, 'A', 'SELL', 100, 95),
      tx(start, 'A', 'SELL', 100, 105),
      replacement,
      tx(feb, 'C', 'SELL', 600, 102),
      tx(feb, 'A', 'BUY', 100),
    ],
    end,
  );
  assert.equal(events.length, 2);
  assert.deepEqual(events[0].exited, [{ symbol: 'A', qty: 200, price: 100, value: 20000 }]);
  assert.equal(events[1].added[0].symbol, 'A');
});

test('unrelated switches continue independently and future trades cannot change an earlier report', () => {
  const trades = [
    ...base,
    tx('2025-12-01', 'B', 'BUY', 10),
    tx(feb, 'B', 'SELL', 10),
    tx(feb, 'D', 'BUY', 10),
    tx(end, 'C', 'SELL', 600),
  ];
  const events = trackRebalances(trades, mar);
  assert.equal(events.length, 2);
  assert.deepEqual(
    events.map((e) => e.portions.map((p) => [p.end, p.sale])),
    [[[mar, null]], [[mar, null]]],
  );
});

test('sell fills crossing a top-up use the same daily VWAP in either import order', () => {
  const fills = [tx(mar, 'C', 'SELL', 250, 80), tx(mar, 'C', 'SELL', 750, 120)];
  for (const sales of [fills, [...fills].reverse(), [tx(mar, 'C', 'SELL', 1000, 110)]]) {
    const events = trackRebalances([...base, tx(feb, 'C', 'BUY', 400), ...sales], end);
    const report = calculateImpact(events, prices({ [mar]: { A: 100 } }), [], end);
    close(report.summary.sold, 6000);
    assert.equal(report.rows[0].result!.details.length, 1);
    assert.equal(report.rows[0].result!.details[0].qty, 600);
  }
});

test('multiple open replacements share one benchmark and preserve individual returns', () => {
  const events = trackRebalances([...base, tx(start, 'D', 'BUY', 600)], end);
  const report = calculateImpact(events, prices({ [end]: { A: 100, C: 115, D: 95 } }), [], end);
  const result = report.rows[0].result!;
  assert.equal(result.benchmarks.length, 1);
  assert.deepEqual(
    result.details.map((d) => d.benchmarkIndex),
    [0, 0],
  );
  close(result.impact, 3000);
  close(result.advantage, 0.05);
});

test('IST midnight resolves to the trading date without borrowing a previous close', () => {
  const day = '2026-06-05';
  const [utc, legacy] = historyKeys(day);
  assert.equal(legacy.toISOString(), '2026-06-04T18:30:00.000Z');
  const history = historyCollector((s) => (s === 'OLD' ? 'A' : s));
  history.add({ symbol: 'OLD', date: legacy, close: 101 });
  assert.equal(history.values()[0].date.toISOString(), utc.toISOString());
  history.add({ symbol: 'A', date: utc, close: 103 });
  history.add({ symbol: 'A', date: legacy, close: 104 });
  history.add({ symbol: 'A', date: utc, close: 0 });
  const prices = buildSplitAdjustedPriceMap(history.values(), [], new Map());
  assert.equal(prices.size, 1);
  assert.equal(prices.get(day)?.get('A'), 103);
  assert.equal(prices.has('2026-06-04'), false);
});

test('legacy adjusted closes are restored to the correct units before and after a bonus', () => {
  const actions = [tx(mar, 'A', 'BONUS', 2)];
  const history = historyCollector((s) => s);
  for (const [day, close] of [
    ['2026-03-09', 50],
    [mar, 50],
    [end, 55],
  ] as const) {
    history.add({ symbol: 'A', date: historyKeys(day)[1], close });
  }
  const events = trackRebalances(
    [...base, tx('2026-03-09', 'C', 'SELL', 300), tx(end, 'C', 'SELL', 300)],
    end,
  );
  const result = calculateImpact(
    events,
    buildSplitAdjustedPriceMap(history.values(), actions, new Map()),
    actions,
    end,
  ).rows[0].result!;
  close(result.benchmarks[0].old, 0);
  close(result.benchmarks[1].old, 0.1);
  close(result.impact, -3000);
});

test('screener fallback reverses only later applied adjustments and rejects uncertain data', () => {
  const split = { exDate: mar, ratio: 2, appliedAt: new Date(mar) };
  close(screenerClose(40, feb, [split], [{ exDate: end, ratio: 0.8 }])!, 100);
  close(screenerClose(50, mar, [split], [])!, 50);
  assert.equal(screenerClose(50, feb, [{ ...split, appliedAt: null }], []), null);
  assert.equal(screenerClose(0, feb, [], []), null);
  const report = calculateImpact(trackRebalances(base, end), prices({ [end]: { A: 100 } }), [], end);
  assert.deepEqual(report.rows[0].issues, [{ symbol: 'C', day: end, reason: 'Open stock close' }]);
});
