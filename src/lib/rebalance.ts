import type { RebalanceInputHolding, RebalanceOrderItem } from './types';
import { roundToTick } from './tick-utils';

export type { RebalanceInputHolding };
export interface TargetHolding {
  symbol: string;
  sector?: string;
  currentQty: number;
  currentValue: number;
  currentWeight: number;
  targetQty: number;
  targetWeight: number;
  requestedWeight?: number;
  price: number;
  tick?: number;
  lot?: number;
  isLocked: boolean;
  isNew: boolean;
  manual?: boolean;
}

export interface RebalanceAction {
  symbol: string;
  action: 'BUY' | 'SELL';
  qty: number;
  value: number;
  currentQty: number;
  targetQty: number;
}

export interface RebalanceState {
  holdings: TargetHolding[];
  cashflow: number;
  totalEquity: number;
  effectiveEquity: number;
  diffThreshold: number; // fraction, converted to percentage points at the UI boundary
  minTrade: number;
  dpFee: number; // inclusive estimate per distinct stock sold
}

export const paise = (amount: number) => Math.round(amount * 100);
export const money = (amount: number) => paise(amount) / 100;
const pct = (value: number, total: number) => total > 0 ? value * 100 / total : 0;

export function revalue(state: RebalanceState, holdings = state.holdings): RebalanceState {
  const total = holdings.reduce((sum, h) => sum + paise(h.currentQty * h.price), 0);
  const target = holdings.reduce((sum, h) => sum + paise(h.targetQty * h.price), 0);
  return {
    ...state, totalEquity: total / 100, effectiveEquity: Math.max(0, total + paise(state.cashflow)) / 100,
    holdings: holdings.map(h => ({
      ...h, currentValue: money(h.currentQty * h.price),
      currentWeight: pct(paise(h.currentQty * h.price), total),
      targetWeight: pct(paise(h.targetQty * h.price), target),
    })),
  };
}

export function initializeRebalanceState(current: RebalanceInputHolding[], totalEquity = 0): RebalanceState {
  return revalue({
    totalEquity, effectiveEquity: totalEquity, cashflow: 0, diffThreshold: 0, minTrade: 100, dpFee: 15.34,
    holdings: current.map(h => ({
      symbol: h.symbol, sector: h.sector, currentQty: h.quantity, currentValue: h.currentValue,
      currentWeight: 0, targetQty: h.quantity, targetWeight: 0, isLocked: false, isNew: false,
      price: Number.isFinite(h.price) && h.price > 0 ? h.price : 0,
    })),
  });
}

export function editHolding(state: RebalanceState, symbol: string, patch: Partial<TargetHolding>) {
  return revalue(state, state.holdings.map(h => h.symbol === symbol ? { ...h, ...patch } : h));
}

export function recalculateOnQtyChange(state: RebalanceState, symbol: string, qty: number) {
  const row = state.holdings.find(h => h.symbol === symbol);
  if (!row || row.isLocked || !Number.isSafeInteger(qty) || qty < 0 ||
      !Number.isSafeInteger(paise(row.price * qty))) return state;
  return editHolding(state, symbol, { targetQty: qty, requestedWeight: undefined, manual: true });
}

// Allocate the remaining equity after fixed positions. Only explicit allocation
// commands resize positions. A quote update alone never places a proposed trade.
function distribute(state: RebalanceState, equal: boolean, symbol?: string, weight?: number) {
  const { holdings, effectiveEquity } = state;
  if (holdings.some(h => !Number.isSafeInteger(paise(h.price)) || paise(h.price) <= 0)) return state;
  const locked = holdings.filter(h => h.isLocked).reduce((s, h) => s + paise(h.targetQty * h.price), 0);
  const remaining = Math.max(0, paise(effectiveEquity) - locked);
  const assigned = Math.min(remaining, Math.round((weight ?? 0) * paise(effectiveEquity) / 100));
  const others = holdings.filter(h => !h.isLocked && h.symbol !== symbol);
  const basis = (h: TargetHolding) => equal ? 1 : h.requestedWeight ?? h.targetWeight;
  const sum = others.reduce((s, h) => s + basis(h), 0);
  return revalue(state, holdings.map(h => {
    if (h.isLocked) return h;
    const share = sum > 0 ? basis(h) / sum : 1 / Math.max(1, others.length);
    const value = h.symbol === symbol ? assigned : (remaining - assigned) * share;
    const lot = h.lot || 1;
    const targetQty = Math.round(value / paise(h.price) / lot) * lot;
    return {
      ...h, targetQty, manual: false,
      requestedWeight: h.symbol === symbol ? weight : pct(value, paise(effectiveEquity)),
    };
  }));
}

export function recalculateOnWeightChange(state: RebalanceState, symbol: string, weight: number) {
  if (!Number.isFinite(weight) || weight < 0 || weight > 100 ||
      !state.holdings.some(h => h.symbol === symbol && !h.isLocked)) return state;
  return distribute(state, false, symbol, weight);
}

export function recalculateOnCashflowChange(state: RebalanceState, cashflow: number) {
  if (!Number.isSafeInteger(paise(cashflow))) return state;
  return distribute(revalue({ ...state, cashflow: money(Math.max(-state.totalEquity, cashflow)) }), false);
}

export const applyEquiweight = (state: RebalanceState) => distribute(state, true);
export const redistribute = (state: RebalanceState) => distribute(state, false);
export const setDiffThreshold = (state: RebalanceState, diffThreshold: number) => ({ ...state, diffThreshold });

export function addStock(state: RebalanceState, symbol: string, price: number, sector?: string) {
  if (state.holdings.some(h => h.symbol === symbol)) return state;
  return revalue(state, [...state.holdings, {
    symbol, sector, currentQty: 0, currentValue: 0, currentWeight: 0, targetQty: 0,
    targetWeight: 0, price: price > 0 && Number.isFinite(price) ? price : 0, isLocked: false, isNew: true,
  }]);
}

export function removeStock(state: RebalanceState, symbol: string) {
  const row = state.holdings.find(h => h.symbol === symbol);
  if (!row || row.isLocked) return state;
  return row.isNew ? revalue(state, state.holdings.filter(h => h !== row)) : recalculateOnQtyChange(state, symbol, 0);
}

export function calculateSummary(state: RebalanceState) {
  const actions: RebalanceAction[] = [];
  const skipped = new Map<string, string>();
  const warnings: string[] = [];
  let buys = 0, sells = 0;
  for (const h of state.holdings) {
    if (!Number.isSafeInteger(paise(h.price)) || paise(h.price) <= 0) {
      warnings.push(h.symbol + ' has no valid price');
      continue;
    }
    const diff = h.targetQty - h.currentQty;
    if (!diff) continue;
    const qty = Math.abs(diff);
    const cost = qty * paise(h.price);
    if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(qty) || h.targetQty < 0 || qty % (h.lot || 1)) {
      warnings.push(h.symbol + ' has an invalid order quantity');
      continue;
    }
    // A deposit can require trades even when the allocation percentages stay identical.
    const drift = pct(cost, paise(state.effectiveEquity));
    if (!h.manual && !h.isNew && h.targetQty !== 0) {
      if (drift < state.diffThreshold * 100) skipped.set(h.symbol, 'Below drift threshold');
      else if (cost < paise(state.minTrade)) skipped.set(h.symbol, 'Below trade minimum');
      if (skipped.has(h.symbol)) continue;
    }
    if (diff > 0) buys += cost;
    else sells += cost;
    actions.push({ symbol: h.symbol, action: diff > 0 ? 'BUY' : 'SELL', qty, value: cost / 100,
      currentQty: h.currentQty, targetQty: h.targetQty });
  }
  return { actions, warnings, skipped, totalBuyValue: buys / 100, totalSellValue: sells / 100,
    netCashImpact: (sells - buys) / 100 };
}

export function planOrders(state: RebalanceState): RebalanceOrderItem[] {
  const rows = new Map(state.holdings.map(h => [h.symbol, h]));
  return calculateSummary(state).actions.map(a => {
    const row = rows.get(a.symbol)!;
    return {
      symbol: a.symbol, exchange: 'NSE', transactionType: a.action, quantity: a.qty,
      price: roundToTick(row.price, row.tick), currentPrice: row.price,
      currentQty: a.currentQty, targetQty: a.targetQty, product: 'CNC', orderType: 'LIMIT',
    };
  });
}

export function holdingsSignature(rows: RebalanceInputHolding[]) {
  return JSON.stringify(rows.map(h => [h.symbol, h.quantity]).sort());
}

type ReviewDraft = { orders?: RebalanceOrderItem[]; removed: RebalanceOrderItem[]; reviewing: boolean };

export function savePlan(state: RebalanceState, current: RebalanceInputHolding[], review?: ReviewDraft) {
  const limit = ({ symbol, price, quantity }: RebalanceOrderItem) => ({ symbol, price, quantity });
  const limits = review?.orders && { active: review.orders.map(limit), removed: review.removed.map(limit), reviewing: review.reviewing };
  const { cashflow, diffThreshold, minTrade, dpFee } = state;
  return JSON.stringify({ version: 2, limits, signature: holdingsSignature(current), cashflow, diffThreshold, minTrade, dpFee,
    holdings: state.holdings.map(({ symbol, sector, isNew, isLocked, targetQty, manual, requestedWeight }) =>
      ({ symbol, sector, isNew, isLocked, targetQty, manual, requestedWeight })) });
}

export function restorePlan(raw: string, current: RebalanceInputHolding[]) {
  const data = JSON.parse(raw);
  const legacy = data.state;
  const draft = (legacy ?? data) as RebalanceState;
  const signature = legacy ? holdingsSignature(draft.holdings.filter(h => !h.isNew)
    .map(h => ({ symbol: h.symbol, quantity: h.currentQty } as RebalanceInputHolding))) : data.signature;
  if ((!legacy && data.version !== 2) || signature !== holdingsSignature(current)) throw Error('Holdings changed');
  let state = initializeRebalanceState(current);
  for (const h of draft.holdings) {
    if (typeof h.symbol !== 'string' || !Number.isSafeInteger(h.targetQty) || h.targetQty < 0) throw Error('Invalid draft');
    if (h.isNew) state = addStock(state, h.symbol, 0, h.sector);
    state = editHolding(state, h.symbol, {
      targetQty: h.targetQty, manual: !!h.manual, isLocked: !!h.isLocked,
      requestedWeight: Number.isFinite(h.requestedWeight) ? h.requestedWeight : undefined,
    });
  }
  const { cashflow, diffThreshold, minTrade = 100, dpFee = state.dpFee } = draft;
  if (![cashflow, diffThreshold, minTrade, dpFee].every(Number.isFinite) ||
      Math.min(diffThreshold, minTrade, dpFee) < 0) throw Error('Invalid preferences');
  return revalue({ ...state, cashflow, diffThreshold, minTrade, dpFee });
}

// Rebuild order metadata from the matched holdings. Never persist broker results or approvals.
export function restoreLimits(raw: string, state: RebalanceState): ReviewDraft {
  const { limits } = JSON.parse(raw);
  if (!limits) return { removed: [], reviewing: false };
  const seen = new Set<string>();
  function rebuild({ symbol, price, quantity }: Pick<RebalanceOrderItem, 'symbol' | 'price' | 'quantity'>): RebalanceOrderItem {
    const h = state.holdings.find(row => row.symbol === symbol);
    if (!h || seen.has(symbol) || h.targetQty === h.currentQty || !Number.isFinite(price) || price <= 0 ||
        !Number.isSafeInteger(quantity) || quantity <= 0) throw Error('Invalid saved limit');
    seen.add(symbol);
    const buying = h.targetQty > h.currentQty;
    const targetQty = h.currentQty + (buying ? quantity : -quantity);
    if (targetQty < 0 || !Number.isSafeInteger(targetQty)) throw Error('Invalid saved quantity');
    return { symbol, price, quantity, currentPrice: h.price, currentQty: h.currentQty, targetQty,
      exchange: 'NSE', transactionType: buying ? 'BUY' : 'SELL', product: 'CNC', orderType: 'LIMIT' };
  }
  return { orders: limits.active.map(rebuild), removed: limits.removed.map(rebuild), reviewing: limits.reviewing === true };
}
