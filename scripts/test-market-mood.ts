import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marketMood, moodZone, moodComparison } from '../src/lib/market-mood';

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
    ['Oversold', 'Value zone', 'Value zone', 'Neutral', 'Neutral', 'Elevated', 'Elevated', 'Overheated']);
});

test('weak breadth at 28 indicates potential value and overheating starts at 80', () => {
  assert.equal(moodZone(28), 'Value zone');
  assert.equal(moodZone(100), 'Overheated');
});

test('equal decimal sums tie even when their moving-average components differ', () => {
  const prior = history.map(p => ({ ...p, pctAbove20Dma: 32.2, pctAbove50Dma: 30.2, pctAbove200Dma: 28.2 }));
  const latest = { ...now, pctAbove20Dma: 30.2, pctAbove50Dma: 30.2, pctAbove200Dma: 30.2 };
  assert.equal(marketMood([...prior, latest], now.date)?.breadthRank, 50);
});

test('one year keeps 250 scored sessions after the separate 120-session warm-up', () => {
  const days = Array.from({ length: 400 }, (_, i) => day(i, i % 101));
  const trend = marketMood(days, day(399).date)!.trend;
  assert.equal(trend.length, 250);
  assert.equal(trend[0].date, day(150).date);
  assert.equal(trend[0].score, marketMood(days.slice(0, 151), day(150).date)?.score);
  assert.equal(trend[249].date, day(399).date);
  assert.equal(marketMood(days.slice(0, 250), day(399).date)?.trend.length, 130);
});

test('comparisons use chronological endpoints even for reverse drags', () => {
  const start = { date: '2026-01-02', score: 35 };
  const finish = { date: '2026-01-05', score: 41 };
  const closes = { [start.date]: 25000, [finish.date]: 24500 };
  const result = moodComparison(finish, start, closes);
  assert.deepEqual(result, moodComparison(start, finish, closes));
  assert.equal(result.points, 6);
  assert.deepEqual(result.nifty, { points: -500, percent: -2 });
  assert.equal(moodComparison(start, finish, { [start.date]: 25000 }).nifty, null);
  for (const close of [0, -1, NaN]) {
    const partial = moodComparison(start, finish, { ...closes, [finish.date]: close });
    assert.equal(partial.nifty, null);
    assert.equal(partial.points, 6);
  }
});
