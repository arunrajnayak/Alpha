import { calculateBrokerageCharges } from './charges';
import { calculateSummary, type RebalanceState } from './rebalance';

/** Value the executable proposal only. Skipped trades leave their original positions intact. */
export function previewRebalance(state: RebalanceState) {
  const summary = calculateSummary(state);
  const orders = new Map(summary.actions.map(order => [order.symbol, order]));
  const sectors = new Map<string, { name: string; before: number; after: number }>();
  let before = 0;
  let after = 0;
  for (const holding of state.holdings) {
    const name = holding.sector?.trim() || 'Unclassified';
    const sector = sectors.get(name) ?? { name, before: 0, after: 0 };
    const order = orders.get(holding.symbol);
    const delta = order ? order.value * (order.action === 'BUY' ? 1 : -1) : 0;
    sector.before += holding.currentValue;
    sector.after += holding.currentValue + delta;
    before += holding.currentValue;
    after += holding.currentValue + delta;
    sectors.set(name, sector);
  }
  const charges = calculateBrokerageCharges(summary.totalBuyValue, summary.totalSellValue);
  const cash = state.cashflow + summary.netCashImpact - charges.totalCharges;
  return {
    before, after, cash, charges, summary,
    sectors: Array.from(sectors.values(), sector => ({
      ...sector,
      beforePct: before > 0 ? 100 * sector.before / before : 0,
      afterPct: after > 0 ? 100 * sector.after / after : 0,
    })).sort((a, b) => b.after - a.after || b.before - a.before),
  };
}
