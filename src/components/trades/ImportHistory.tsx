'use client';

import { useState, useEffect } from 'react';
import { Button } from '@heroui/react';
import { format } from 'date-fns';
import { AlphaAlertDialog } from '@/components/ui/AlphaModal';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import { notify } from '@/components/ui/toast';
import { getImportHistory, revertImport, clearAllTransactions } from '@/app/actions';
import { useLiveData } from '@/context/LiveDataContext';

type ImportBatch = {
  id: number;
  filename: string;
  timestamp: Date;
  count: number;
  startDate?: Date | null;
  endDate?: Date | null;
};

export default function ImportHistory() {
  const { privacyMode } = useLiveData();
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [loading, setLoading] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogConfig, setDialogConfig] = useState<{
    title: string;
    message: string;
    action: () => Promise<void>;
  } | null>(null);

  const fetchHistory = async () => {
    try {
      const history = await getImportHistory();
      setBatches(history.filter((batch) => batch.count > 0));
    } catch (error) {
      console.error('Failed to fetch import history:', error);
    }
  };

  useEffect(() => {
    let active = true;
    getImportHistory()
      .then((history) => {
        if (active) setBatches(history.filter((batch) => batch.count > 0));
      })
      .catch((error) => {
        console.error('Failed to fetch import history:', error);
      });
    return () => {
      active = false;
    };
  }, []);

  const openConfirmation = (title: string, message: string, action: () => Promise<void>) => {
    setDialogConfig({ title, message, action });
    setDialogOpen(true);
  };

  const handleConfirm = async () => {
    if (!dialogConfig) return;
    setLoading(true);
    setDialogOpen(false);

    try {
      await dialogConfig.action();
      await fetchHistory();
      notify.success('Operation successful');
    } catch (error) {
      console.error('Operation failed:', error);
      notify.error('Operation failed');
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
    <RevealCard className="glass-card p-6 mt-6 space-y-4">
      <div className="flex justify-between items-center gap-2">
        <h2 className="text-xl font-semibold text-foreground">Import History</h2>
        {!privacyMode && batches.length > 0 && (
          <Button variant="danger-soft" size="sm" onPress={RequestClearAll} isDisabled={loading}>
            Clear All Data
          </Button>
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
                      Period: {format(new Date(batch.startDate), 'dd MMM yyyy')} -{' '}
                      {format(new Date(batch.endDate), 'dd MMM yyyy')}
                    </p>
                  )}
                </div>
              </div>
              {!privacyMode && (
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => RequestRevert(batch.id)}
                  isDisabled={loading}
                  className="border-warning/50 text-warning/80 hover:border-warning hover:text-warning"
                >
                  Revert
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <AlphaAlertDialog
        open={dialogOpen}
        onClose={() => !loading && setDialogOpen(false)}
        onConfirm={handleConfirm}
        title={dialogConfig?.title ?? 'Confirm'}
        description={dialogConfig?.message ?? ''}
        confirmLabel="Confirm"
        status="danger"
        isPending={loading}
      />
    </RevealCard>
  );
}
