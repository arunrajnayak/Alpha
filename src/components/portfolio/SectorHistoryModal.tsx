'use client';

import { showDetail } from '@/components/ui/revealDetail';
import { useEffect, useId, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChartPie, faXmark } from '@fortawesome/free-solid-svg-icons';
import SectorHistoryChart from './SectorHistoryChart';

interface WeeklySnapshotItem {
  date: Date;
  sectorAllocation: string | null;
}

interface SectorHistoryModalProps {
  open: boolean;
  data: WeeklySnapshotItem[];
  onClose: () => void;
}

export default function SectorHistoryModal({
  open,
  data,
  onClose,
}: SectorHistoryModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        showDetail(dialog);
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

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

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) dialog.returnValue = '';
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="m-auto w-[min(calc(100vw-1.5rem),64rem)] max-h-[calc(100dvh-2rem)] rounded-2xl border border-glass-edge bg-dialog text-foreground shadow-2xl p-0 backdrop:bg-overlay/75 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="p-4 sm:p-6 flex flex-col gap-4 max-h-[calc(100dvh-2rem)] overflow-y-auto scroll-fade-y scroll-fade-[20px]">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-10 shrink-0 rounded-xl bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center">
                <FontAwesomeIcon icon={faChartPie} className="text-brand-secondary-text text-lg" />
              </div>
              <div className="min-w-0">
                <h1
                  id={titleId}
                  className="panel-title text-foreground truncate"
                >
                  Sector Allocation History
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Weekly portfolio allocation breakdown across sectors
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="p-2 text-dim hover:text-foreground rounded-xl hover:bg-glass-hover transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Close modal"
            >
              <FontAwesomeIcon icon={faXmark} className="w-5 h-5" />
            </button>
          </div>

          <SectorHistoryChart data={data} hideTitle />
        </div>
      )}
    </dialog>
  );
}
