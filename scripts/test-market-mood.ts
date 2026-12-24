import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marketMood, moodZone } from '../src/lib/market-mood';

function day(index: number, level = 50) {
  return {
    date: new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10),
    totalStocks: 2000,
    pctAbove20Dma: level, pctAbove50Dma: level, pctAbove100Dma: level, pctAbove200Dma: level,
    pctNearAth10: level, pctNearAth20: level, pctNearAth30: level,
  };
}
const history = Array.from({ length: 120 }, (_, i) => day(i));
const now = day(120);

test('requires 120 distinct, valid, prior broad observations', () => {
  for (const invalid of [
    day(119), day(121), { ...now, date: '2025-02-31' }, { ...now, totalStocks: 499 },
    { ...now, pctNearAth10: NaN }, { ...now, pctAbove50Dma: 101 },
  ]) assert.equal(marketMood([...history, invalid], now.date), null);
});

test('ties are neutral and extremes stay bounded', () => {
  for (const n of [0, 50, 100]) {
    assert.equal(marketMood([day(120, n), ...history], now.date)?.score, n);
  }
});

test('uses the full prior window and no future information', () => {
  const mixed = { ...now, pctAbove20Dma: 80, pctNearAth10: 10 };
  const result = marketMood([...history, mixed, day(121, 100)], day(121).date);
  assert.deepEqual(result?.trend, [{ date: now.date, score: 55 }, { date: day(121).date, score: 100 }]);
  assert.equal(marketMood([...history, mixed], day(125).date)?.stale, true);
  assert.equal(marketMood([...history, mixed], day(123).date)?.stale, false);
});

test('zones match the displayed integer boundaries', () => {
  assert.deepEqual([20, 21, 39, 40, 60, 61, 79, 80].map(moodZone),
    ['Value zone', 'Cautious', 'Cautious', 'Neutral', 'Neutral', 'Optimistic', 'Optimistic', 'Overheated']);
});
