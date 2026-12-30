'use client';

import { ActionButton } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { useState, useEffect } from 'react';
import { getImportHistory, revertImport, clearAllTransactions } from '@/app/actions';

import { formatMarketDate } from '@/lib/tz';
import { format } from 'date-fns';

type ImportBatch = {
  id: number;
  filename: string;
  timestamp: Date;
  count: number;
  startDate?: Date | null;
  endDate?: Date | null;
};

export default function ImportHistory() {
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [loading, setLoading] = useState(false);

  // Dialog State
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogConfig, setDialogConfig] = useState<{
    title: string;
    message: string;
    action: () => Promise<void>;
  } | null>(null);

  // Snackbar State
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error';
  }>({ open: false, message: '', severity: 'success' });

  const fetchHistory = async () => {
    try {
      const history = await getImportHistory();
      // Filter out zero-count batches (failed or empty imports)
      setBatches(history.filter((batch) => batch.count > 0));
    } catch (error) {
      console.error('Failed to fetch import history:', error);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const openConfirmation = (title: string, message: string, action: () => Promise<void>) => {
    setDialogConfig({ title, message, action });
    setDialogOpen(true);
  };

  const handleConfirm = async () => {
    if (!dialogConfig) return;

    setLoading(true);
    setDialogOpen(false); // Close immediately for better UX, or wait? Better UX to show loading elsewhere or keep dialog open.
    // Let's close dialog and show loading on the specific item or globally. Current design uses global loading state which disables buttons.

    try {
      await dialogConfig.action();
      await fetchHistory();
      setSnackbar({ open: true, message: 'Operation completed', severity: 'success' });
    } catch (error) {
      console.error('Operation failed:', error);
      setSnackbar({ open: true, message: 'Operation failed', severity: 'error' });
    } finally {
      setLoading(false);
      setDialogConfig(null);
    }
  };

  const RequestRevert = (batchId: number) => {
    openConfirmation(
      'Revert Import?',
      'Are you sure you want to revert this import? This will delete all trades associated with it.',
      () => revertImport(batchId)
    );
  };

  const RequestClearAll = () => {
    openConfirmation(
      'Clear All Data?',
      'DANGER: This will delete ALL transactions and import history. This action cannot be undone. Are you sure?',
      () => clearAllTransactions()
    );
  };

  return (
    <div className="glass-card p-6 mt-6 space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-foreground">Import History</h2>
        {batches.length > 0 && (
          <ActionButton className="gap-2 border border-border text-loss" onPress={RequestClearAll} isDisabled={loading}>
            Clear All Data
          </ActionButton>
        )}
      </div>
      {batches.length === 0 ? (
        <p className="text-muted-foreground text-center py-4">No import history found.</p>
      ) : (
        <div className="space-y-3">
          {batches.map((batch) => (
            <div
              key={batch.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-glass-fill border border-border gap-3"
            >
              <div>
                <p className="text-foreground font-medium">{batch.filename}</p>
                <div className="flex flex-col gap-1">
                  <p className="text-sm text-muted-foreground">
                    {format(new Date(batch.timestamp), 'MMM d, yyyy HH:mm')} • {batch.count} trades
                  </p>
                  {batch.startDate && batch.endDate && (
                    <p className="text-xs text-primary-text font-mono">
                      Period: {formatMarketDate(new Date(batch.startDate), 'dd MMM yyyy')} -{' '}
                      {formatMarketDate(new Date(batch.endDate), 'dd MMM yyyy')}
                    </p>
                  )}
                </div>
              </div>
              <ActionButton
                className="gap-2 border border-border text-warning-text"
                onPress={() => RequestRevert(batch.id)}
                isDisabled={loading}
              >
                Revert
              </ActionButton>
            </div>
          ))}
        </div>
      )}
      {/* Confirmation Dialog */}
      <Dialog
        open={dialogOpen}
        size="default"
        onOpenChange={(next) => {
          if (!next && !loading) setDialogOpen(false);
        }}
        title={<div className="flex flex-wrap items-center gap-2">{dialogConfig?.title}</div>}
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <p className="text-muted-foreground">{dialogConfig?.message}</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={() => setDialogOpen(false)} isDisabled={loading}>
            Cancel
          </ActionButton>
          <ActionButton autoFocus={true} className="gap-2 text-loss" onPress={handleConfirm} isDisabled={loading}>
            Confirm
          </ActionButton>
        </div>
      </Dialog>
      {/* Snackbar Status */}
      <Toast open={snackbar.open} onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))} duration={6000}>
        <Notice severity={snackbar.severity} onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}>
          {snackbar.message}
        </Notice>
      </Toast>
    </div>
  );
}
