'use client';

import { useMemo } from 'react';
import { formatNumber } from '@/lib/format';
import type { StockEventItem, StockPositionSummary } from '@/app/actions/stock-details';

interface MyPositionSectionProps {
  symbol: string;
  position: StockPositionSummary;
  events: StockEventItem[];
  privacyMode: boolean;
}

interface GroupedTradeRow {
  key: string;
  date: string;
  type: string;
  quantity: number;
  avgPrice: number;
  rawAvgPrice: number;
  adjusted: boolean;
}

export default function MyPositionSection({
  symbol,
  position,
  events,
  privacyMode,
}: MyPositionSectionProps) {
  const { groupedTrades, hasAdjusted } = useMemo(() => {
    // Collect unique split/bonus events from both corporate actions and Transaction rows
    const splitEvents: Array<{ date: string; ratio: number }> = [];
    const addSplit = (date: string, ratio: number | null | undefined) => {
      if (!ratio || ratio <= 1) return;
      const dup = splitEvents.some(s => Math.abs(Date.parse(s.date) - Date.parse(date)) <= 3 * 86_400_000);
      if (!dup) splitEvents.push({ date, ratio });
    };
    for (const ev of events) {
      if (ev.kind === 'SPLIT' || ev.kind === 'BONUS') addSplit(ev.date, ev.ratio);
    }
    for (const t of position.trades) {
      if (t.type === 'SPLIT' || t.type === 'BONUS') addSplit(t.date, t.splitRatio);
    }

    const factorForDate = (tradeDate: string): number => {
      let factor = 1;
      for (const s of splitEvents) {
        if (s.date > tradeDate) factor *= s.ratio;
      }
      return factor;
    };

    const map = new Map<
      string,
      {
        date: string;
        type: string;
        weightedAdjSum: number;
        weightedRawSum: number;
        adjQtySum: number;
        rawQtySum: number;
        count: number;
        rawPriceSum: number;
        adjusted: boolean;
      }
    >();

    for (const t of position.trades) {
      // Synthetic SPLIT / BONUS rows are already listed in Events & Corporate Actions
      if (t.type !== 'BUY' && t.type !== 'SELL') continue;

      const factor = factorForDate(t.date);
      const adjQty = t.quantity * factor;
      const adjPrice = t.price / factor;
      const isAdj = factor > 1.001;

      const key = `${t.date}__${t.type}`;
      const existing = map.get(key);
      if (existing) {
        existing.weightedAdjSum += adjPrice * adjQty;
        existing.weightedRawSum += t.price * t.quantity;
        existing.adjQtySum += adjQty;
        existing.rawQtySum += t.quantity;
        existing.rawPriceSum += t.price;
        existing.count += 1;
        existing.adjusted = existing.adjusted || isAdj;
      } else {
        map.set(key, {
          date: t.date,
          type: t.type,
          weightedAdjSum: adjPrice * adjQty,
          weightedRawSum: t.price * t.quantity,
          adjQtySum: adjQty,
          rawQtySum: t.quantity,
          rawPriceSum: t.price,
          count: 1,
          adjusted: isAdj,
        });
      }
    }

    const rows: GroupedTradeRow[] = Array.from(map.entries())
      .map(([key, g]) => ({
        key,
        date: g.date,
        type: g.type,
        quantity: g.adjQtySum,
        avgPrice: g.adjQtySum > 0 ? g.weightedAdjSum / g.adjQtySum : g.rawPriceSum / g.count,
        rawAvgPrice: g.rawQtySum > 0 ? g.weightedRawSum / g.rawQtySum : g.rawPriceSum / g.count,
        adjusted: g.adjusted,
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.type.localeCompare(b.type));

    return { groupedTrades: rows, hasAdjusted: rows.some(r => r.adjusted) };
  }, [position.trades, events]);

  if (groupedTrades.length === 0) {
    return (
      <div className="glass-card panel-body text-center py-10 space-y-1">
        <h2 className="panel-title">No Trades</h2>
        <p className="text-xs text-muted-foreground">
          You haven&apos;t executed any trades in <strong>{symbol}</strong> yet.
        </p>
      </div>
    );
  }

  return (
    <div className="glass-card panel-body space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Trades ({groupedTrades.length})</h2>
        {hasAdjusted && (
          <span className="text-[10px] font-medium text-dim">Split-adjusted</span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead>
            <tr className="border-b border-border text-[10px] uppercase tracking-wider text-dim">
              <th className="text-left py-2 pr-3 font-semibold">Date</th>
              <th className="text-left py-2 px-2 font-semibold">Type</th>
              <th className="text-right py-2 px-2.5 font-semibold">Qty</th>
              <th className="text-right py-2 pl-2.5 font-semibold">Price</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {groupedTrades.map(row => (
              <tr key={row.key} className="hover:bg-row-hover/60 transition-colors">
                <td className="py-2 pr-3 text-subtle whitespace-nowrap">{row.date}</td>
                <td className="py-2 px-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      row.type === 'BUY'
                        ? 'bg-success/15 text-gain border-success/25'
                        : 'bg-destructive/15 text-loss border-destructive/25'
                    }`}
                  >
                    {row.type}
                  </span>
                </td>
                <td className="py-2 px-2.5 text-right font-semibold text-foreground whitespace-nowrap">
                  {privacyMode ? '••••' : formatNumber(row.quantity, 0, 0)}
                </td>
                <td
                  className="py-2 pl-2.5 text-right font-medium text-foreground whitespace-nowrap"
                  title={row.adjusted ? `Unadjusted: ₹${formatNumber(row.rawAvgPrice, 2)}` : undefined}
                >
                  ₹{formatNumber(row.avgPrice, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
