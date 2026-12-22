import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addStock, initializeRebalanceState, recalculateOnWeightChange, setDiffThreshold } from '../src/lib/rebalance';
import { previewRebalance } from '../src/lib/rebalance-preview';

function plan() {
  return initializeRebalanceState(['A', 'B'].map(symbol => ({
    symbol, sector: symbol === 'A' ? 'Energy' : 'Banks',
    price: 100, quantity: 10, currentValue: 1000, invested: 1000, pnl: 0, pnlPercent: 0,
  })), 2000);
}

test('editing weights projects actual sector weights without mutating a draft', () => {
  const state = recalculateOnWeightChange(plan(), 'A', 70);
  const original = structuredClone(state);
  const result = previewRebalance(state);
  assert.deepEqual(state, original);
  assert.equal(result.summary.actions.length, 2);
  assert.equal(result.sectors[0].beforePct, 50);
  assert.equal(result.sectors[0].afterPct, 70);
  assert.ok(result.charges.totalCharges > 0);
  assert.equal(result.cash, -result.charges.totalCharges);
});

test('ignored trades do not change projected values or fees', () => {
  const state = setDiffThreshold(recalculateOnWeightChange(plan(), 'A', 55), 0.10);
  const result = previewRebalance(state);
  assert.equal(result.summary.actions.length, 0);
  assert.equal(result.cash, 0);
  assert.deepEqual(result.sectors.map(row => row.afterPct), [50, 50]);
});

test('cash reconciles after a deposit, withdrawal, or new unclassified position', () => {
  const state = recalculateOnWeightChange(addStock(plan(), 'C', 120), 'C', 40);
  for (const cashflow of [500, -100, 0]) {
    const result = previewRebalance({ ...state, cashflow });
    assert.ok(result.sectors.some(row => row.name === 'Unclassified' && row.before === 0 && row.after > 0));
    assert.ok(Math.abs(result.before + cashflow - result.after - result.charges.totalCharges - result.cash) < 0.001);
  }
});

test('liquidation has zero exposure and only credits sale proceeds after charges', () => {
  const state = plan();
  state.holdings.forEach(row => { row.targetQty = 0; row.targetWeight = 0; });
  const result = previewRebalance(state);
  assert.equal(result.after, 0);
  assert.ok(result.sectors.every(row => row.afterPct === 0));
  assert.equal(result.cash, 2000 - result.charges.totalCharges);
});
