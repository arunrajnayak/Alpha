import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { marketMood, moodZone, moodComparison } from '../src/lib/market-mood';

function day(index: number, level = 50, overrides: Record<string, number | string> = {}) {
  return {
    date: new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10),
    totalStocks: 2000,
    pctAbove20Dma: level,
    pctAbove50Dma: level,
    pctAbove100Dma: level,
    pctAbove200Dma: level,
    pctNearAth10: level,
    pctNearAth20: level,
    pctNearAth30: level,
    pctNear52wHigh: level,
    pctNear52wLow: 100 - level,
    netNhNl52w: 2 * level - 100,
    niftyVol20d: 15,
    ...overrides,
  };
}

const history = Array.from({ length: 252 }, (_, i) => day(i));
const now = day(252);

test('requires 252 distinct, valid, prior broad observations', () => {
  for (const invalid of [
    day(251), // duplicate date
    day(253), // future relative to now.date
    { ...now, date: '2025-02-31' },
    { ...now, totalStocks: 499 },
    { ...now, netNhNl52w: NaN },
    { ...now, netNhNl52w: 101 },
    { ...now, niftyVol20d: -1 },
    { ...now, pctAbove50Dma: 101 },
  ]) {
    assert.equal(marketMood([...history, invalid], now.date), null);
  }
});

test('ties are neutral (50) and extremes stay bounded', () => {
  assert.equal(marketMood([...history, day(252, 50)], now.date)?.score, 50);
  // Low breadth (0) + lowest NH-NL (rank 0) + flat vol (volCalmRank = 50) -> 0.4*0 + 0.3*0 + 0.3*50 = 15
  const weak = marketMood([...history, day(252, 0)], now.date);
  assert.equal(weak?.score, 15);
  // Low vol (volCalmRank = 100) + high breadth (100) + high NH-NL (rank 100) -> 100
  const max = marketMood([...history, day(252, 100, { niftyVol20d: 5 })], now.date);
  assert.equal(max?.score, 100);
  // High vol (volCalmRank = 0) + 0 breadth + 0 NH-NL rank -> 0
  const min = marketMood([...history, day(252, 0, { niftyVol20d: 40 })], now.date);
  assert.equal(min?.score, 0);
});

test('EMA-5 smoothing and zero look-ahead bias', () => {
  const first = day(252, 80, { niftyVol20d: 10 }); // raw = 0.4*80 + 0.3*100 + 0.3*100 = 92
  const second = day(253, 50, { niftyVol20d: 15 }); // raw ~ 0.4*50 + 0.3*49.8 + 0.3*50.2 ~ 50
  const r1 = marketMood([...history, first], first.date)!;
  assert.equal(r1.score, 92);
  const r2 = marketMood([...history, first, second], second.date)!;
  assert.equal(r2.trend[0].score, 92); // adding future day does not alter prior score
  // EMA-5 step from 92 toward ~50: alpha = 2/6 = 1/3 -> ~92 + (50-92)/3 = 78
  assert.ok(r2.score >= 76 && r2.score <= 80, `Expected ~78, got ${r2.score}`);
  assert.equal(marketMood([...history, first], day(257).date)?.stale, true);
  assert.equal(marketMood([...history, first], day(256).date)?.stale, false);
});

test('zones match the validated regime boundaries', () => {
  assert.deepEqual(
    [20, 21, 39, 40, 60, 61, 79, 80].map(moodZone),
    ['Risk-Off', 'Weak', 'Weak', 'Neutral', 'Neutral', 'Constructive', 'Constructive', 'Strong'],
  );
});

test('5-day slope direction classifies rising, stabilizing, and falling regimes', () => {
  const base = Array.from({ length: 252 }, (_, i) => day(i, 50));
  const up = Array.from({ length: 6 }, (_, i) => day(252 + i, 50 + i * 8, { niftyVol20d: 15 - i }));
  const down = Array.from({ length: 6 }, (_, i) => day(252 + i, 50 - i * 8, { niftyVol20d: 15 + i }));
  const flat = Array.from({ length: 6 }, (_, i) => day(252 + i, 50));
  assert.equal(marketMood([...base, ...up], up[5].date)?.direction, 'rising');
  assert.equal(marketMood([...base, ...down], down[5].date)?.direction, 'falling');
  assert.equal(marketMood([...base, ...flat], flat[5].date)?.direction, 'stabilizing');
});

test('one year keeps 250 scored sessions after the separate 252-session warm-up', () => {
  const days = Array.from({ length: 560 }, (_, i) => day(i, i % 101, { niftyVol20d: 10 + (i % 20) }));
  const res = marketMood(days, day(559).date)!;
  assert.equal(res.trend.length, 250);
  assert.equal(res.trend[0].date, day(310).date);
  assert.equal(res.trend[249].date, day(559).date);
  assert.equal(marketMood(days.slice(0, 382), day(559).date)?.trend.length, 130);
});

test('exact numerical parity with Python v3_simple_ema5 backtest fixture', () => {
  const fixturePath = path.join(process.cwd(), 'scripts/fixtures/mmi-parity-v3.json');
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf-8')) as {
    inputs: Parameters<typeof marketMood>[0];
    expected: Array<{ date: string; score: number }>;
  };
  const lastDate = fixture.inputs[fixture.inputs.length - 1].date;
  const result = marketMood(fixture.inputs, lastDate)!;
  assert.equal(result.trend.length, fixture.expected.length);
  for (let i = 0; i < fixture.expected.length; i++) {
    assert.equal(result.trend[i].date, fixture.expected[i].date, `Date mismatch at index ${i}`);
    assert.equal(
      result.trend[i].score,
      fixture.expected[i].score,
      `Score mismatch on ${fixture.expected[i].date}: TS=${result.trend[i].score} vs Python=${fixture.expected[i].score}`,
    );
  }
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
