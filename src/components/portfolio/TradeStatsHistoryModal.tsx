'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Clock, Percent, Target, X } from 'lucide-react';
import { Bar, ChartPanel } from '@/components/ui/PageSkeleton';
import { showDetail } from '@/components/ui/revealDetail';
import type { StatsModalMetric } from '@/lib/finance/trade-stats-history';

export function TradeStatsHistorySkeleton({ metric }: { metric: StatsModalMetric }) {
  return (
    <>
      <ChartPanel framed={false} className="animate-pulse h-[260px] sm:h-[340px] shrink-0 rounded-xl border border-border-subtle bg-card/40 p-2 sm:p-4" />
      {metric !== 'avgHolding' && <Bar className="animate-pulse h-4 w-40 mx-auto -mt-2" />}
      <div aria-hidden="true" className="animate-pulse grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="rounded-2xl border border-highlight/[0.07] bg-muted/40 p-3 sm:px-4 sm:py-3.5 flex flex-col gap-1">
            <Bar className="h-4 w-2/3" />
            <Bar className="h-6 sm:h-8 w-1/2" />
            <Bar className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    </>
  );
}

export default function TradeStatsHistoryModal({ metric, onClose, children }: {
  metric: StatsModalMetric;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isHolding = metric === 'avgHolding';
  const isWinLoss = metric === 'winLoss';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) showDetail(dialog);
  }, []);

  // Fallback light-dismiss for browsers without native `closedby` (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={onClose}
      className="trade-stats-dialog m-auto w-[min(calc(100vw-1.5rem),56rem)] max-h-[calc(100dvh-2rem)] rounded-2xl border border-glass-edge bg-dialog text-foreground shadow-2xl p-0 backdrop:bg-overlay/75 backdrop:backdrop-blur-sm"
    >
      <div className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-5 max-h-[calc(100dvh-2rem)] overflow-y-auto scroll-fade-y scroll-fade-[20px]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`size-10 shrink-0 rounded-xl flex items-center justify-center bg-gradient-to-br ${
                isHolding
                  ? 'from-warning/20 to-warning/5'
                  : isWinLoss
                    ? 'from-success/20 to-destructive/5'
                    : 'from-positive/20 to-negative/5'
              }`}
            >
              {isHolding ? (
                <Clock className="text-warning-text size-[18px]" aria-hidden />
              ) : isWinLoss ? (
                <Target className="text-gain size-[18px]" aria-hidden />
              ) : (
                <Percent className="text-positive-text size-[18px]" aria-hidden />
              )}
            </div>
            <div className="min-w-0">
              <h1
                id={titleId}
                className="panel-title text-foreground truncate"
              >
                {isHolding
                  ? 'Avg. Holding History'
                  : isWinLoss
                    ? 'Win / Loss Ratio History'
                    : 'Avg. Gain / Loss History'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="p-2 text-dim hover:text-foreground rounded-xl hover:bg-glass-hover transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Close modal"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {children}
      </div>
    </dialog>
  );
}
