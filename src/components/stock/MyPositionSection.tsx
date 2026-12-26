'use client';

import { useMemo } from 'react';
import { formatNumber } from '@/lib/format';
import type { StockPositionSummary } from '@/app/actions/stock-details';

interface MyPositionSectionProps {
  symbol: string;
  position: StockPositionSummary;
  privacyMode: boolean;
}

interface GroupedTradeRow {
  key: string;
  date: string;
  type: string;
  quantity: number;
  avgPrice: number;
}

export default function MyPositionSection({
  symbol,
  position,
  privacyMode,
}: MyPositionSectionProps) {
  const groupedTrades = useMemo<GroupedTradeRow[]>(() => {
    const map = new Map<string, { date: string; type: string; weightedSum: number; qtySum: number; count: number; priceSum: number }>();

    for (const t of position.trades) {
      const key = `${t.date}__${t.type}`;
      const existing = map.get(key);
      if (existing) {
        existing.weightedSum += t.price * t.quantity;
        existing.qtySum += t.quantity;
        existing.priceSum += t.price;
        existing.count += 1;
      } else {
        map.set(key, {
          date: t.date,
          type: t.type,
          weightedSum: t.price * t.quantity,
          qtySum: t.quantity,
          priceSum: t.price,
          count: 1,
        });
      }
    }

    return Array.from(map.entries())
      .map(([key, g]) => ({
        key,
        date: g.date,
        type: g.type,
        quantity: g.qtySum,
        avgPrice: g.qtySum > 0 ? g.weightedSum / g.qtySum : g.priceSum / g.count,
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.type.localeCompare(b.type));
  }, [position.trades]);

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
      <h2 className="panel-title">Trades ({groupedTrades.length})</h2>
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
                        : row.type === 'SELL'
                        ? 'bg-destructive/15 text-loss border-destructive/25'
                        : 'bg-warning/15 text-warning-text border-warning/25'
                    }`}
                  >
                    {row.type}
                  </span>
                </td>
                <td className="py-2 px-2.5 text-right font-semibold text-foreground whitespace-nowrap">
                  {privacyMode ? '••••' : formatNumber(row.quantity, 0)}
                </td>
                <td className="py-2 pl-2.5 text-right font-medium text-foreground whitespace-nowrap">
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
