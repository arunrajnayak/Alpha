'use client';

import { formatNumber } from '@/lib/format';
import type { StockPositionSummary } from '@/app/actions/stock-details';

interface MyPositionSectionProps {
  symbol: string;
  position: StockPositionSummary;
  privacyMode: boolean;
}

const mask = (privacy: boolean, val: string) => (privacy ? '••••' : val);

export default function MyPositionSection({
  symbol,
  position,
  privacyMode,
}: MyPositionSectionProps) {
  const isGain = position.unrealizedPnL >= 0;
  const isRealizedGain = position.realizedPnL >= 0;

  return (
    <div className="space-y-4">
      {position.status === 'held' && (
        <div className="glass-card panel-body space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="panel-title">Your Active Position</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {position.holdingAgeDays !== null
                  ? `Held for ${position.holdingAgeDays} days`
                  : 'Current portfolio holding'}
              </p>
            </div>
            {position.portfolioWeightPct !== null && (
              <span className="px-2.5 py-1 rounded-full bg-primary/15 border border-primary/30 text-xs font-bold text-primary-text tabular-nums">
                Weight: {privacyMode ? '••%' : `${position.portfolioWeightPct.toFixed(2)}%`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Quantity</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {mask(privacyMode, formatNumber(position.quantity, 0))}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Avg Cost</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {mask(privacyMode, `₹${formatNumber(position.avgCost, 2)}`)}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Invested</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {mask(privacyMode, `₹${formatNumber(position.invested, 0)}`)}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Current Value</div>
              <div className="text-base font-bold text-foreground mt-0.5">
                {mask(privacyMode, `₹${formatNumber(position.currentValue, 0)}`)}
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Unrealized P&L</div>
              <div className={`text-base font-bold mt-0.5 ${isGain ? 'text-gain' : 'text-loss'}`}>
                {mask(privacyMode, `${isGain ? '+' : ''}₹${formatNumber(position.unrealizedPnL, 0)}`)}
              </div>
              <div className={`text-[11px] font-semibold ${isGain ? 'text-gain' : 'text-loss'}`}>
                {isGain ? '+' : ''}{position.unrealizedPnLPct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">DD Since Entry</div>
              <div className="text-base font-bold text-loss mt-0.5">
                {position.drawdownSinceEntryPct !== null
                  ? `${position.drawdownSinceEntryPct.toFixed(1)}%`
                  : '—'}
              </div>
              {position.peakSinceEntry && (
                <div className="text-[10px] text-dim">Peak ₹{formatNumber(position.peakSinceEntry, 2)}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {position.status === 'exited' && (
        <div className="glass-card panel-body flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="panel-title">Previously Held (Exited)</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              No active shares currently held in {symbol}.
            </p>
          </div>
          <div className="text-right tabular-nums">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">Realized P&L</div>
            <div className={`text-lg font-bold ${isRealizedGain ? 'text-gain' : 'text-loss'}`}>
              {mask(privacyMode, `${isRealizedGain ? '+' : ''}₹${formatNumber(position.realizedPnL, 0)}`)}
            </div>
          </div>
        </div>
      )}

      {position.status === 'none' && (
        <div className="glass-card panel-body text-center py-10 space-y-1">
          <h2 className="panel-title">Not in Your Portfolio</h2>
          <p className="text-xs text-muted-foreground">
            You haven&apos;t executed any trades in <strong>{symbol}</strong> yet.
          </p>
        </div>
      )}

      {/* Trade Ledger */}
      {position.trades.length > 0 && (
        <div className="glass-card panel-body space-y-3">
          <h2 className="panel-title">Trade Ledger ({position.trades.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-wider text-dim">
                  <th className="text-left py-2 pr-3 font-semibold">Date</th>
                  <th className="text-left py-2 px-2 font-semibold">Type</th>
                  <th className="text-right py-2 px-2.5 font-semibold">Qty</th>
                  <th className="text-right py-2 px-2.5 font-semibold">Price</th>
                  <th className="text-right py-2 px-2.5 font-semibold">Value</th>
                  <th className="text-right py-2 pl-2.5 font-semibold hidden sm:table-cell">Order ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {position.trades.map(t => (
                  <tr key={t.id} className="hover:bg-row-hover/60 transition-colors">
                    <td className="py-2 pr-3 text-subtle whitespace-nowrap">{t.date}</td>
                    <td className="py-2 px-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          t.type === 'BUY'
                            ? 'bg-success/15 text-gain border-success/25'
                            : t.type === 'SELL'
                            ? 'bg-destructive/15 text-loss border-destructive/25'
                            : 'bg-warning/15 text-warning-text border-warning/25'
                        }`}
                      >
                        {t.type}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-right font-semibold text-foreground">
                      {mask(privacyMode, formatNumber(t.quantity, 0))}
                    </td>
                    <td className="py-2 px-2.5 text-right text-subtle">
                      ₹{formatNumber(t.price, 2)}
                    </td>
                    <td className="py-2 px-2.5 text-right font-semibold text-foreground">
                      {mask(privacyMode, `₹${formatNumber(t.value, 0)}`)}
                    </td>
                    <td className="py-2 pl-2.5 text-right text-dim hidden sm:table-cell">
                      {t.orderId ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
