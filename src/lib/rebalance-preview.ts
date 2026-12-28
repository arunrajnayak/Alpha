import { calculateBrokerageCharges } from './charges';
import { calculateSummary, paise, money, revalue, type RebalanceState } from './rebalance';
import type { RebalanceChargesBreakdown, RebalanceOrderItem } from './types';

type Trade = Pick<RebalanceOrderItem, 'symbol' | 'transactionType' | 'price' | 'quantity'>;

export function estimateCharges(buy: number, sell: number): RebalanceChargesBreakdown {
  const { exchangeTxnCharge, ...fees } = calculateBrokerageCharges(buy, sell);
  return { ...fees, exchangeTurnover: exchangeTxnCharge, totalCharges: money(fees.totalCharges) };
}

export function funding(orders: Trade[], cashflow: number, dpFee: number, brokerFees?: RebalanceChargesBreakdown) {
  let buys = 0, sells = 0;
  const sold = new Set<string>();
  for (const order of orders) {
    const amount = paise(order.price) * order.quantity;
    if (order.transactionType === 'BUY') buys += amount;
    else {
      sold.add(order.symbol);
      sells += amount;
    }
  }
  const fees = brokerFees ?? estimateCharges(buys / 100, sells / 100);
  const dp = sold.size * paise(dpFee);
  const total = paise(fees.totalCharges) + dp;
  const remaining = sells + paise(cashflow) - buys - total;
  return {
    buys: buys / 100, sells: sells / 100, expenditure: (buys + total) / 100,
    charges: { ...fees, dp: dp / 100, totalCharges: total / 100 },
    cash: remaining / 100, shortage: Math.max(0, -remaining) / 100,
  };
}

export function planningTrades(state: RebalanceState): Trade[] {
  return calculateSummary(state).actions.map(a => ({
    symbol: a.symbol, transactionType: a.action, quantity: a.qty, price: a.value / a.qty,
  }));
}

// Exposure is marked at LTP. Cash uses the actual proposed limit prices in review.
export function previewRebalance(state: RebalanceState, orders: Trade[] = planningTrades(state), brokerFees?: RebalanceChargesBreakdown) {
  const trades = new Map(orders.map(o => [o.symbol, o]));
  const projected = revalue(state, state.holdings.map(h => {
    const o = trades.get(h.symbol);
    const delta = o ? o.quantity * (o.transactionType === 'BUY' ? 1 : -1) : 0;
    return { ...h, targetQty: h.currentQty + delta };
  }));
  const sectors = new Map<string, { name: string; before: number; after: number }>();
  let after = 0;
  for (const h of projected.holdings) {
    const name = h.sector?.trim() || 'Unclassified';
    const sector = sectors.get(name) ?? { name, before: 0, after: 0 };
    sector.before = money(sector.before + h.currentValue);
    sector.after = money(sector.after + h.price * h.targetQty);
    after = money(after + h.price * h.targetQty);
    sectors.set(name, sector);
  }
  const before = projected.totalEquity;
  return {
    before, after, projected, summary: calculateSummary(state), ...funding(orders, state.cashflow, state.dpFee, brokerFees),
    sectors: Array.from(sectors.values(), sector => ({
      ...sector,
      beforePct: before > 0 ? 100 * sector.before / before : 0,
      afterPct: after > 0 ? 100 * sector.after / after : 0,
    })).sort((a, b) => b.after - a.after || b.before - a.before),
  };
}

// Binary search a proportional scale, then fill affordable whole lots in
// descending order of the value still missing from each requested allocation.
export function fitOrders<T extends Trade>(state: RebalanceState, orders: T[], feeFloor = 0) {
  const rows = new Map(state.holdings.map(h => [h.symbol, h]));
  const eligible = orders.filter(o => o.transactionType === 'BUY' && !rows.get(o.symbol)?.isLocked);
  const fixed = orders.filter(o => !eligible.includes(o));
  const lot = (o: T) => rows.get(o.symbol)?.lot || 1;
  // Keep the current Kite fee estimate as a conservative floor until the
  // amended basket can be checked. The DP estimate is already included.
  const balance = (proposed: T[]) => {
    const result = funding(proposed, state.cashflow, state.dpFee);
    return money(result.cash - Math.max(0, feeFloor - result.charges.totalCharges));
  };
  if (balance(orders) >= 0) return orders;
  const scaled = (ratio: number) => eligible.map(o => ({
    ...o, quantity: Math.floor(o.quantity * ratio / lot(o)) * lot(o),
  }));
  let low = 0, high = 1;
  for (let i = 0; i < 52; i++) {
    const mid = (low + high) / 2;
    if (balance([...fixed, ...scaled(mid)]) >= 0) low = mid;
    else high = mid;
  }
  const targets = scaled(low);
  const priority = targets.map((o, i) => ({ order: o, max: eligible[i].quantity }))
    .sort((a, b) => (b.max - b.order.quantity) * b.order.price - (a.max - a.order.quantity) * a.order.price ||
      a.order.symbol.localeCompare(b.order.symbol));
  for (const { order, max } of priority) {
    let left = 0, right = Math.floor((max - order.quantity) / lot(order));
    const start = order.quantity;
    while (left < right) {
      const n = Math.ceil((left + right) / 2);
      order.quantity = start + n * lot(order);
      if (balance([...fixed, ...targets]) >= 0) left = n;
      else right = n - 1;
    }
    order.quantity = start + left * lot(order);
  }
  return [...fixed, ...targets.filter(o => o.quantity > 0)];
}
