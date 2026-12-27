const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');

const { signalReasons, tradingRestriction } = require('../src/components/screener/signalReasons.ts');

test('BE and circuit restrictions share one line only when both apply', () => {
  assert.equal(tradingRestriction(true, null), 'BE (Trade-to-Trade)');
  assert.equal(tradingRestriction(false, 4.1), '±2% daily circuit');
  assert.equal(tradingRestriction(false, 10.5), '±5% daily circuit');
  assert.equal(tradingRestriction(false, 15), '');
  assert.deepEqual(signalReasons({ circuitBandPct: 10.5 }, {
    signalType: 'yellow', isUnranked: true, unrankedReason: 'BE category (Trade-to-Trade)',
    isBE: true, by50Dma: true, byDrawdownWarn: true,
  }), ['BE (Trade-to-Trade) · ±5% daily circuit', 'Below 50 DMA', 'Down > 20% from peak since entry']);
});

test('exit keeps the stricter ATH threshold and the independent entry drawdown', () => {
  assert.deepEqual(signalReasons({}, {
    signalType: 'red', isUnranked: true, unrankedReason: 'Below 200 DMA, > 30% below ATH',
    byFilter: true, byDrawdown: true, byDrawdownWarn: true,
  }), ['Below 200 DMA and > 30% below ATH', 'Down > 25% from peak since entry']);
});

test('locked exit retains other failed filters and minimum holding period', () => {
  assert.deepEqual(signalReasons({}, {
    signalType: 'red', isUnranked: true, unrankedReason: 'Below 200 DMA, Price < ₹50',
    byFilter: true, protected: true,
  }), ['Below 200 DMA and > 25% below ATH', 'Price < ₹50', 'Min hold not met (< 14 days)']);
});
