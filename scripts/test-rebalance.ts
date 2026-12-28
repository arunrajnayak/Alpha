import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyEquiweight, calculateSummary, editHolding, initializeRebalanceState, planOrders, recalculateOnCashflowChange,
  recalculateOnQtyChange, recalculateOnWeightChange, restorePlan, revalue, savePlan, setDiffThreshold,
} from '../src/lib/rebalance';
import { funding, fitOrders, previewRebalance } from '../src/lib/rebalance-preview';
import { parseEquityMargins } from '../src/lib/zerodha/margins';
import { resolveOrderSeries } from '../src/lib/zerodha/order-series';
import { chunkOrders } from '../src/lib/kite-basket';

const holdings = ['A', 'B'].map(symbol => ({
  symbol, price: 100, quantity: 10, currentValue: 1000, invested: 1000, pnl: 0, pnlPercent: 0,
}));
const start = () => initializeRebalanceState(holdings);
const quantities = (state: ReturnType<typeof start>) => state.holdings.map(h => h.targetQty);

test('increasing exact quantity works beyond 100% with all other holdings locked', () => {
  const locked = editHolding(start(), 'B', { isLocked: true });
  const edited = recalculateOnQtyChange(locked, 'A', 35);
  assert.deepEqual(quantities(edited), [35, 10]);
  assert.deepEqual(quantities(recalculateOnQtyChange(locked, 'A', 11)), [11, 10]);
  assert.deepEqual(quantities(recalculateOnQtyChange(start(), 'A', 11)), [11, 10]);
  assert.deepEqual(quantities(locked), [10, 10]);
  assert.ok(previewRebalance(edited).shortage > 2500);
  assert.equal(quantities(applyEquiweight(edited))[1], 10);
  assert.equal(quantities(recalculateOnCashflowChange(edited, 400))[1], 10);
  for (const qty of [-1, 0.5, NaN, Infinity]) assert.equal(recalculateOnQtyChange(edited, 'A', qty), edited);
});

test('funding changes produce orders even with unchanged weights and drift filter', () => {
  const state = recalculateOnCashflowChange(setDiffThreshold(start(), .01), 400);
  assert.equal(calculateSummary(state).actions.length, 2);
  assert.deepEqual(quantities(state), [12,12]);
  const liquidation = recalculateOnQtyChange(recalculateOnCashflowChange(state, -2000), 'A', 0);
  assert.deepEqual(quantities(liquidation), [0,0]);
  assert.ok(calculateSummary(liquidation).actions.every(o => o.qty === 10));
  assert.equal(previewRebalance(liquidation).after, 0);
  assert.equal(previewRebalance(initializeRebalanceState([])).cash, 0);
});

test('automatic trade thresholds preserve manual buys and explicit exits', () => {
  const state = { ...start(), minTrade: 5000, diffThreshold: 1 };
  const manual = recalculateOnQtyChange(recalculateOnQtyChange(state, 'A', 11), 'B', 0);
  assert.equal(calculateSummary(manual).actions.length, 2);
  const automatic = recalculateOnWeightChange(state, 'A', 55);
  assert.equal(calculateSummary(automatic).skipped.size, 2);
  assert.equal(previewRebalance(automatic).cash, 0);
  const missing = editHolding(start(), 'A', { price: 0 });
  assert.ok(calculateSummary(missing).warnings.length);
  assert.equal(recalculateOnWeightChange(missing, 'A', 50), missing);
});

test('charges can cause a one-paisa shortage even when buys are below sales', () => {
  const orders = [
    { symbol:'A', transactionType:'BUY' as const, quantity: 1, price: 99777.76 },
    { symbol:'B', transactionType:'SELL' as const, quantity: 1, price: 100000 },
  ];
  assert.equal(funding(orders, 0, 0).shortage, 0);
  assert.equal(funding(orders, 0, 0).cash, 0);
  orders[0].price += .01;
  assert.equal(funding(orders, 0, 0).shortage, .01);
  assert.equal(funding(orders, .01, 0).shortage, 0);
  assert.equal(funding(orders, .01, 15.34).shortage, 15.34);
  orders[0].price = 99850;
  assert.equal(funding(orders, 0, 0).shortage, 72.33);
});

test('fit respects locks, lots, costs and residual cash', () => {
  const state = editHolding(recalculateOnWeightChange(start(), 'A', 80), 'A', { lot: 2 });
  const orders = planOrders(state);
  const fitted = fitOrders(state, orders);
  assert.equal(fitted.find(o => o.symbol === 'A')?.quantity, 4);
  assert.equal(fitted.find(o => o.symbol === 'B')?.quantity, 6);
  assert.equal(funding(fitted, 0, state.dpFee).shortage, 0);
  const locked = editHolding(state, 'A', { isLocked: true });
  assert.ok(funding(fitOrders(locked, orders), 0, state.dpFee).shortage > 0);
  assert.equal(orders[0].quantity, 6);
  const tight = { ...state, cashflow: 20 };
  assert.equal(fitOrders(tight, orders, 35).find(o => o.symbol === 'A')?.quantity, 4);
});

test('review uses limits for expenditure, latest LTP for exposure, and removed orders stay out', () => {
  const state = recalculateOnQtyChange(start(), 'A', 11);
  const order = { ...planOrders(state)[0], price: 120 };
  const live = revalue(state, state.holdings.map(h => ({ ...h, price: 110 })));
  const result = previewRebalance(live, [order]);
  assert.equal(result.buys, 120);
  assert.equal(result.after, 2310);
  assert.equal(previewRebalance(live, []).after, 2200);
  assert.equal(previewRebalance(live, []).cash, 0);
});

test('draft restores intent against live prices and rejects changed positions', () => {
  const edited = recalculateOnQtyChange(start(), 'A', 25);
  const raw = savePlan(edited, holdings);
  assert.equal(raw.includes('"price"'), false);
  const fresh = holdings.map(h => ({ ...h, price: 180 }));
  for (const saved of [raw, JSON.stringify({ state: edited })]) {
    const restored = restorePlan(saved, fresh);
    assert.equal(restored.totalEquity, 3600);
    assert.deepEqual(quantities(restored), [25,10]);
    assert.throws(() => restorePlan(saved, fresh.map(h => ({ ...h, quantity: 11 }))));
  }
});

test('live balance takes precedence including zero, absent data is not zero', () => {
  assert.equal(parseEquityMargins({ equity: { available: { live_balance: 450, cash: 0 } } }).availableCash, 450);
  assert.equal(parseEquityMargins({ available: { live_balance: 0, cash: 400 } }).availableCash, 0);
  assert.equal(parseEquityMargins({ available: { cash: '20.20' } }).availableCash, 20.2);
  assert.throws(() => parseEquityMargins({ available: { live_balance: null, cash: 'invalid' } }));
  assert.throws(() => parseEquityMargins({ enabled: false, available: { cash: 0 } }));
});

test('reject invalid ticks, lots and oversells before basket preparation', async () => {
  const order = planOrders(recalculateOnQtyChange(start(), 'A', 0))[0];
  const lookup = async () => ({ exchange:'NSE', instrumentType:'EQ', tickSize:.05, lotSize:2 });
  for (const patch of [{quantity:12}, {quantity:3}, {price:100.01}, {price:0}]) {
    await assert.rejects(resolveOrderSeries([{...order,...patch}], lookup));
  }
  assert.deepEqual(chunkOrders(Array.from({length:41}, (_, i) => i)).map(a => a.length), [20,20,1]);
});
