import { PortfolioEngine } from '@/lib/portfolio-engine';
import { txTypePriority, type ResolvedTx } from './contributors-calc';

type Position = { symbol: string; qty: number; price: number; value: number };
type Portion = Position & { end: string; sale: number | null; factor: number };
type Switch = { date: string; exited: Position[]; added: Position[]; portions: Portion[] };
const epsilon = 0.00001;

function position(symbol: string, qty: number, price: number): Position {
  return { symbol, qty, price, value: qty * price };
}

// The opening lot is always first in the FIFO queue. Once exhausted it
// cannot be reopened by a top-up, even when the position itself stays open.
export function trackRebalances(transactions: ResolvedTx[], asOf: string) {
  const engine = new PortfolioEngine();
  const events: Switch[] = [];
  const active = new Map<string, { event: Switch; lot: Position; remaining: number; factor: number }>();
  const days = new Map<string, ResolvedTx[]>();
  for (const tx of transactions) {
    if (tx.ymd > asOf) continue;
    if (!days.has(tx.ymd)) days.set(tx.ymd, []);
    days.get(tx.ymd)!.push(tx);
  }

  for (const date of [...days.keys()].sort()) {
    const flows = new Map<string, { start: number; buy: Position; sell: Position }>();
    for (const tx of days.get(date)!.sort((a, b) => txTypePriority(a.type) - txTypePriority(b.type))) {
      const { symbol, type } = tx;
      if (type === 'SYMBOL_CHANGE') continue; // already canonicalized
      if (type === 'BUY' || type === 'SELL') {
        if (!flows.has(symbol))
          flows.set(symbol, {
            start: engine.holdings.get(symbol)?.qty ?? 0,
            buy: position(symbol, 0, 0),
            sell: position(symbol, 0, 0),
          });
        const flow = flows.get(symbol)!;
        const side = type === 'BUY' ? flow.buy : flow.sell;
        side.qty += tx.quantity;
        side.value += tx.quantity * tx.price;
        side.price = side.value / side.qty;
      } else if (type === 'SPLIT' || type === 'BONUS') {
        const tracked = active.get(symbol);
        if (tracked && tx.splitRatio && tx.splitRatio > 0) tracked.factor *= tx.splitRatio;
      }
      engine.processTransaction(tx);
    }

    const event: Switch = { date, exited: [], added: [], portions: [] };
    for (const [symbol, { start, buy, sell }] of flows) {
      // Tradebook imports consolidate fills per side per day. Use the same
      // weighted price for individual orders, even across a FIFO lot boundary.
      const tracked = active.get(symbol);
      if (tracked && sell.qty > 0) {
        const qty = Math.min(tracked.remaining, sell.qty / tracked.factor);
        tracked.event.portions.push({
          ...position(symbol, qty, tracked.lot.price),
          end: date,
          sale: sell.price,
          factor: tracked.factor,
        });
        tracked.remaining -= qty;
        if (tracked.remaining < epsilon) active.delete(symbol);
      }
      const end = engine.holdings.get(symbol)?.qty ?? 0;
      if (start > epsilon && end < epsilon && sell.qty)
        event.exited.push(position(symbol, start, sell.price));
      if (start < epsilon && end > epsilon && buy.qty) event.added.push(position(symbol, end, buy.price));
    }
    if (!event.exited.length || !event.added.length) continue;
    events.push(event);
    for (const lot of event.added) active.set(lot.symbol, { event, lot, remaining: lot.qty, factor: 1 });
  }
  for (const { event, lot, remaining, factor } of active.values()) {
    event.portions.push({ ...position(lot.symbol, remaining, lot.price), end: asOf, sale: null, factor });
  }
  return events;
}

const sum = (rows: Position[]) => rows.reduce((total, row) => total + row.value, 0);
type Prices = Map<string, Map<string, number>>;

export function calculateImpact(
  events: Switch[],
  prices: Prices,
  actions: ResolvedTx[],
  asOf: string,
  recovered = new Set<string>(),
) {
  const bySymbol = new Map<string, ResolvedTx[]>();
  for (const action of actions) {
    if (!bySymbol.has(action.symbol)) bySymbol.set(action.symbol, []);
    bySymbol.get(action.symbol)!.push(action);
  }
  const summary = { sold: 0, open: 0, wins: 0, losses: 0, ties: 0, excluded: 0 };
  const rows = events
    .map(({ date, exited, added, portions }) => {
      const proceeds = sum(exited);
      const purchases = sum(added);
      const capital = Math.min(proceeds, purchases);
      const missing = new Set<string>();
      const issues: { symbol: string; day: string; reason: string }[] = [];
      const valid = (symbol: string, day: string, reason: string, price?: number) => {
        if (price && price > 0 && Number.isFinite(price)) return price;
        const key = symbol + ' · ' + day;
        if (!missing.has(key)) issues.push({ symbol, day, reason });
        missing.add(key);
        return 0;
      };
      for (const stock of [...added, ...exited]) valid(stock.symbol, date, 'Trade price', stock.price);
      let actual = 0,
        retained = 0,
        sold = 0,
        soldCapital = 0;
      // Store one retained basket per valuation date, shared by every
      // replacement sold that day and by all open positions.
      const benchmarks = [...new Set(portions.map((p) => p.end))].map((end) => {
        const benchmark = exited.map((stock) => {
          const { symbol } = stock;
          const close = valid(symbol, end, 'Exited stock close', prices.get(end)?.get(symbol));
          const factor = (bySymbol.get(symbol) ?? []).reduce(
            (f, a) => (a.ymd > date && a.ymd <= end ? f * (a.splitRatio || 1) : f),
            1,
          );
          return {
            symbol,
            close,
            factor,
            fromScreener: recovered.has(symbol + ':' + end),
            change: (close * factor) / (stock.price || 1) - 1,
            weight: stock.value / (proceeds || 1),
          };
        });
        const old = benchmark.reduce((s, b) => s + b.weight * b.change, 0);
        return { end, benchmark, old };
      });
      const indexByDay = new Map(benchmarks.map((b, i) => [b.end, i]));
      const details = portions.map((p) => {
        const amount = (capital * p.value) / (purchases || 1);
        const price = valid(
          p.symbol,
          p.end,
          p.sale === null ? 'Open stock close' : 'Sale price',
          p.sale ?? prices.get(p.end)?.get(p.symbol),
        );
        const change = (price * p.factor) / (p.price || 1) - 1;
        const benchmarkIndex = indexByDay.get(p.end)!;
        const old = benchmarks[benchmarkIndex].old;
        const impact = amount * (change - old);
        actual += amount * change;
        retained += amount * old;
        if (p.sale !== null) {
          sold += impact;
          soldCapital += amount;
        }
        return {
          ...p,
          fromScreener: p.sale === null && recovered.has(p.symbol + ':' + p.end),
          amount,
          priceAtEnd: price,
          change,
          benchmarkIndex,
          old,
          impact,
        };
      });
      const complete = portions.every((p) => p.sale !== null);
      const impact = actual - retained;
      const result = missing.size
        ? null
        : {
            actual,
            retained,
            impact,
            old: retained / capital,
            replacement: actual / capital,
            advantage: impact / capital,
            soldFraction: soldCapital / capital,
            benchmarks,
            details,
          };
      if (!result) summary.excluded++;
      else {
        summary.sold += sold;
        summary.open += complete ? 0 : impact - sold;
        if (complete) {
          if (Math.abs(impact) < 0.005) summary.ties++;
          else if (impact > 0) summary.wins++;
          else summary.losses++;
        }
      }
      return { date, exited, added, proceeds, capital, complete, result, issues, missing: [...missing] };
    })
    .reverse();
  return { asOf, rows, summary };
}

export type ImpactReport = ReturnType<typeof calculateImpact>;
