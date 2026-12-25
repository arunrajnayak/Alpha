'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCoins, faCodeBranch, faArrowsSplitUpAndLeft } from '@fortawesome/free-solid-svg-icons';
import { formatNumber } from '@/lib/format';
import type { StockEventItem } from '@/app/actions/stock-details';

interface EventsTimelineSectionProps {
  symbol: string;
  events: StockEventItem[];
  privacyMode: boolean;
}

export default function EventsTimelineSection({
  symbol,
  events,
  privacyMode,
}: EventsTimelineSectionProps) {
  const totalDividends = events
    .filter(e => e.kind === 'DIVIDEND')
    .reduce((sum, e) => sum + (e.amount ?? 0), 0);

  return (
    <div className="glass-card panel-body space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="panel-title">Events & Corporate Actions</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Dividends received, stock splits, bonuses & demergers
          </p>
        </div>
        {totalDividends > 0 && (
          <div className="px-3 py-1 rounded-full bg-success/10 border border-success/25 text-xs font-bold text-gain tabular-nums">
            Total Dividends: {privacyMode ? '₹••••' : `₹${formatNumber(totalDividends, 2)}`}
          </div>
        )}
      </div>

      {events.length === 0 ? (
        <div className="py-10 text-center text-xs text-muted-foreground">
          No recorded dividends, splits, bonuses, or demergers for <strong>{symbol}</strong>.
        </div>
      ) : (
        <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-border">
          {events.map(ev => {
            const icon =
              ev.kind === 'DIVIDEND'
                ? faCoins
                : ev.kind === 'DEMERGER'
                ? faArrowsSplitUpAndLeft
                : faCodeBranch;
            const badgeClass =
              ev.kind === 'DIVIDEND'
                ? 'bg-success/15 text-gain border-success/30'
                : ev.kind === 'DEMERGER'
                ? 'bg-warning/15 text-warning-text border-warning/30'
                : 'bg-primary/15 text-primary-text border-primary/30';

            return (
              <div key={ev.id} className="relative flex items-start justify-between gap-3 rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3">
                <div className={`absolute -left-6 top-3.5 w-5 h-5 rounded-full flex items-center justify-center border ${badgeClass}`}>
                  <FontAwesomeIcon icon={icon} className="w-2.5 h-2.5" />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-foreground">{ev.title}</span>
                    <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full border ${badgeClass}`}>
                      {ev.kind}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {ev.subtitle}
                    {ev.kind === 'DIVIDEND' && ev.quantity
                      ? ` · Qty: ${privacyMode ? '•••' : formatNumber(ev.quantity, 0)}`
                      : ''}
                  </p>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-[11px] font-semibold text-subtle">{ev.date}</div>
                  {ev.kind === 'DIVIDEND' && ev.amount !== undefined && (
                    <div className="text-xs font-bold text-gain mt-0.5">
                      {privacyMode ? '₹••••' : `+₹${formatNumber(ev.amount, 2)}`}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
