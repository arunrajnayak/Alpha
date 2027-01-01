import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { marketMood, moodZone, moodComparison, moodPeriods, moodScale } from '../src/lib/market-mood';

import {
  ewmaVolatilityState,
  liveMood,
  moodStatus,
  niftyVolatility,
  NIFTY_KEY,
  rollingStock,
  stepEwmaVolatility,
} from '../src/lib/live-mood';
import type { OHLC } from '../src/lib/upstox/types';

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
    niftyVolEwma94: 15,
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
    { ...now, niftyVolEwma94: -1 },
    { ...now, pctAbove50Dma: 101 },
  ]) {
    assert.equal(marketMood([...history, invalid], now.date), null);
  }
});

test('ties are neutral (50) and extremes stay bounded', () => {
  assert.equal(marketMood([...history, day(252, 50)], now.date)?.score, 50);
  // Low breadth (0) + lowest NH-NL (rank 0) + flat vol (volCalmRank = 50) -> 0.5*0 + 0.3*0 + 0.2*50 = 10
  const weak = marketMood([...history, day(252, 0)], now.date);
  assert.equal(weak?.score, 10);
  // Low vol (volCalmRank = 100) + high breadth (100) + high NH-NL (rank 100) -> 100
  const max = marketMood([...history, day(252, 100, { niftyVolEwma94: 5 })], now.date);
  assert.equal(max?.score, 100);
  // High vol (volCalmRank = 0) + 0 breadth + 0 NH-NL rank -> 0
  const min = marketMood([...history, day(252, 0, { niftyVolEwma94: 40 })], now.date);
  assert.equal(min?.score, 0);
});

test('EMA-5 smoothing, prevRaw/prevScore, and zero look-ahead bias', () => {
  const first = day(252, 80, { niftyVolEwma94: 10 }); // raw = 0.5*80 + 0.3*100 + 0.2*100 = 90
  const second = day(253, 50, { niftyVolEwma94: 15 }); // raw ~ 0.5*50 + 0.3*49.8 + 0.2*50.2 ~ 50
  const r1 = marketMood([...history, first], first.date)!;
  assert.equal(r1.score, 90);
  assert.equal(r1.prevScore, null);
  assert.equal(r1.prevRaw, null);
  assert.equal(r1.formulaVersion, 'v4_ewma94_50_30_20');
  const r2 = marketMood([...history, first, second], second.date)!;
  assert.equal(r2.trend[0].score, 90); // adding future day does not alter prior score
  assert.equal(r2.prevScore, 90);
  assert.equal(r2.prevRaw, 90);
  // EMA-5 step from 90 toward ~50: alpha = 2/6 = 1/3 -> ~90 + (50-90)/3 = 76.7 -> 77
  assert.ok(r2.score >= 75 && r2.score <= 78, `Expected ~77, got ${r2.score}`);
  assert.equal(marketMood([...history, first], day(257).date)?.stale, true);
  assert.equal(marketMood([...history, first], day(256).date)?.stale, false);
});

test('zones match the validated regime boundaries', () => {
  assert.deepEqual(
    [20, 21, 39, 40, 60, 61, 79, 80].map(moodZone),
    ['Risk-Off', 'Cautious', 'Cautious', 'Neutral', 'Neutral', 'Bullish', 'Bullish', 'Risk-On'],
  );
});

test('5-day slope direction classifies rising, stabilizing, and falling regimes', () => {
  const base = Array.from({ length: 252 }, (_, i) => day(i, 50));
  const up = Array.from({ length: 6 }, (_, i) => day(252 + i, 50 + i * 8, { niftyVolEwma94: 15 - i }));
  const down = Array.from({ length: 6 }, (_, i) => day(252 + i, 50 - i * 8, { niftyVolEwma94: 15 + i }));
  const flat = Array.from({ length: 6 }, (_, i) => day(252 + i, 50));
  assert.equal(marketMood([...base, ...up], up[5].date)?.direction, 'rising');
  assert.equal(marketMood([...base, ...down], down[5].date)?.direction, 'falling');
  assert.equal(marketMood([...base, ...flat], flat[5].date)?.direction, 'stabilizing');
});

test('history retains five years of scores after warm-up and supports shorter ranges', () => {
  const days = Array.from({ length: 1600 }, (_, i) => day(i, i % 101, { niftyVolEwma94: 10 + (i % 20) }));
  const res = marketMood(days, day(1599).date)!;
  assert.equal(res.trend.length, 1250);
  assert.deepEqual(Object.values(moodPeriods).map(n => res.trend.at(-n)?.date),
    [1537, 1350, 850, 350].map(i => day(i).date));
  assert.equal(res.trend.at(-1)?.date, day(1599).date);
  assert.equal(marketMood(days.slice(0, 382), day(559).date)?.trend.length, 130);
});

test('mood scale fits visible scores, including flat and extreme series', () => {
  const scale = (...scores: number[]) => moodScale(scores.map(score => ({ date: '', score })));
  const narrow = scale(45, 55);
  assert.ok(narrow.top(55) > 0 && narrow.top(55) < 30);
  assert.ok(narrow.top(45) < 100 && narrow.top(45) > 70);
  assert.equal(narrow.top(80), 0);
  assert.equal(narrow.top(20), 100);
  assert.equal(scale(50, 50).top(50), 50);
  assert.deepEqual(scale(0, 100).ticks, [0, 20, 40, 60, 80, 100]);
  for (const score of [0, 100]) assert.ok(scale(score, score).ticks.length >= 2);
});

test('exact numerical parity with Python v4_ewma94_50_30_20 backtest fixture', () => {
  const fixturePath = path.join(process.cwd(), 'scripts/fixtures/mmi-parity-v4.json');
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

test('incremental EWMA step matches full-series computation and avoids boxcar cliff', () => {
  const closes = [25000];
  for (let i = 1; i <= 40; i++) {
    const ret = i === 5 ? 0.03 : -0.004;
    closes.push(closes[i - 1] * (1 + ret));
  }
  const base = ewmaVolatilityState(closes.slice(0, -1))!;
  const full = ewmaVolatilityState(closes)!;
  const step = stepEwmaVolatility(base.prevClose, base.variance, closes[closes.length - 1])!;
  assert.equal(step.vol, full.vol);
  assert.ok(Math.abs(step.variance - full.variance) < 1e-15);

  // Verify repeated close leaves EWMA unchanged
  const dup = stepEwmaVolatility(full.prevClose, full.variance, full.prevClose)!;
  assert.equal(dup.vol, full.vol);

  // No abrupt cliff when a large move crosses session 20
  const at24 = ewmaVolatilityState(closes.slice(0, 25))!.vol;
  const at25 = ewmaVolatilityState(closes.slice(0, 26))!.vol;
  assert.ok(Math.abs(at25 - at24) < 1.0, `Expected smooth EWMA decay, got ${at24} -> ${at25}`);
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

function liveFixture() {
  const date = day(253).date;
  const ts = Date.parse(date + 'T09:15:00+05:30');
  const asOf = ts + 3_600_000;
  const closes = Array.from({ length: 21 }, (_, i) => 20_000 + i * 10);
  const ewma = ewmaVolatilityState(closes)!;
  const candles = Array.from({ length: 251 }, () => ({ high: 110, low: 90, close: 100 }));
  const base = rollingStock('base', candles);
  const stocks = Array.from({ length: 600 }, (_, i) => ({ ...base, key: String(i) }));
  const quotes = new Map<string, OHLC>();
  stocks.forEach(({ key }, i) => {
    const price = i < 450 ? 105 : 95;
    quotes.set(key, { open: 100, high: 106, low: 94, close: price, last_price: price, ts });
  });
  quotes.set(NIFTY_KEY, { open: 20200, high: 20400, low: 20100, close: 20300, ts });
  return {
    date,
    asOf,
    quotes,
    snapshot: {
      date: now.date,
      history: [...history, now],
      stocks,
      closes,
      prevClose: ewma.prevClose,
      prevEwmaVar: ewma.variance,
    },
  };
}

test('provisional score matches the same daily inputs and never compounds EMA', () => {
  const { date, asOf, quotes, snapshot } = liveFixture();
  const result = liveMood(snapshot, quotes, asOf, asOf)!;
  const point = day(253, 75, {
    totalStocks: 600,
    niftyVolEwma94: ewmaVolatilityState([...snapshot.closes, 20300])!.vol,
    niftyVol20d: niftyVolatility([...snapshot.closes, 20300])!,
  });
  const daily = marketMood([...snapshot.history, point], date)!;
  assert.deepEqual(result, { ...daily, status: 'live', asOf, nifty: 20300 });
  const again = liveMood({ ...snapshot, history: [...snapshot.history, day(253, 10)] }, quotes, asOf, asOf)!;
  assert.deepEqual(again, result);
  assert.equal(result.trend.filter(p => p.date === date).length, 1);
  assert.equal(moodStatus(result, true, asOf + 90_001), 'delayed');
  assert.equal(moodStatus(result, false, asOf), 'awaiting');
  assert.equal(moodStatus({ ...daily, status: 'confirmed' }, false, asOf), 'confirmed');
});

test('52-week window drops old extremes and incorporates genuine intraday highs and lows', () => {
  const { asOf, quotes, snapshot } = liveFixture();
  const candles = Array.from({ length: 251 }, () => ({ high: 110, low: 90, close: 100 }));
  assert.deepEqual(rollingStock('0', [{ high: 200, low: 1, close: 1 }, ...candles]), snapshot.stocks[0]);
  for (const [key, quote] of quotes) {
    if (key !== NIFTY_KEY) Object.assign(quote, { high: 120, low: 80 });
  }
  const result = liveMood(snapshot, quotes, asOf, asOf)!;
  assert.equal(result.near52wHigh, 0);
  assert.equal(result.near52wLow, 0);
  assert.equal(result.participation, 75);
});

test('live MMI rejects expired snapshots, missing Nifty, wrong sessions and incomplete OHLC', () => {
  const { asOf, quotes, snapshot } = liveFixture();
  const compute = () => liveMood(snapshot, quotes, asOf, asOf);
  assert.equal(liveMood(snapshot, quotes, asOf, asOf + 90_001), null);
  assert.equal(liveMood({ ...snapshot, stocks: snapshot.stocks.slice(0, 499) }, quotes, asOf, asOf), null);
  for (let i = 0; i < 60; i++) quotes.delete(String(i));
  assert.equal(compute()?.stocks, 540);
  const q = quotes.get('60')!;
  quotes.set('60', { ...q, low: 0 });
  assert.equal(compute(), null);
  quotes.set('60', { ...q, ts: asOf - 86400000 });
  assert.equal(compute(), null);
  quotes.set('60', q);
  quotes.delete(NIFTY_KEY);
  assert.equal(compute(), null);
});
