'use client';

import { ActionButton, Choice } from '@/components/ui/Controls';
import { Eye, CloudUpload, LoaderCircle, Trash2 } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { Dialog } from '@/components/ui/Dialog';
import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { useState, useEffect } from 'react';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChartPie } from '@fortawesome/free-solid-svg-icons';

import { uploadAMFIAction, getAMFIHistory, checkAMFIStatus, deleteAMFIPeriod } from '@/app/actions/amfi';
import { initializeJob, triggerRecalculatePortfolio } from '@/app/actions';

export default function AMFICard() {
  const [amfiFile, setAmfiFile] = useState<File | null>(null);
  const [amfiYear, setAmfiYear] = useState<number>(() => {
    const now = new Date();
    return now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear();
  });
  const [amfiHalf, setAmfiHalf] = useState<'H1' | 'H2'>(() => {
    return new Date().getMonth() < 6 ? 'H2' : 'H1';
  });
  const [isUploadingAMFI, setIsUploadingAMFI] = useState(false);
  const [amfiHistory, setAmfiHistory] = useState<Array<{ period: string; count: number; updatedAt: string }>>([]);
  const [amfiStatus, setAmfiStatus] = useState<{ needsUpdate: boolean; message: string; appliedPeriod: string } | null>(
    null
  );
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [recalcJobId, setRecalcJobId] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const [failed, setFailed] = useState(false);
  const fetchAMFIData = async () => {
    try {
      const [history, status] = await Promise.all([getAMFIHistory(), checkAMFIStatus()]);
      setFailed(false);
      setAmfiHistory(history);
      setAmfiStatus(status);
    } catch (error) {
      setFailed(true);
      console.error('Failed to fetch AMFI data:', error);
    }
  };
  useEffect(() => {
    fetchAMFIData();
  }, []);

  const handleUploadAMFI = async () => {
    if (!amfiFile) return;
    setIsUploadingAMFI(true);
    setSnackbar({ open: true, message: 'Parsing and syncing AMFI data...', severity: 'info' });

    try {
      const formData = new FormData();
      formData.append('file', amfiFile);
      formData.append('year', amfiYear.toString());
      formData.append('halfYear', amfiHalf);

      const result = await uploadAMFIAction(formData);
      if (result.success) {
        setSnackbar({ open: true, message: result.message || 'AMFI data synced!', severity: 'success' });
        setAmfiFile(null);

        const [newHistory, newStatus] = await Promise.all([getAMFIHistory(), checkAMFIStatus()]);
        setAmfiHistory(newHistory);
        setAmfiStatus(newStatus);

        setSnackbar({ open: true, message: 'AMFI data synced! Starting portfolio recompute...', severity: 'info' });
        try {
          const id = await initializeJob('RECALCULATE');
          setRecalcJobId(id);
          await triggerRecalculatePortfolio(id);
          setSnackbar({ open: true, message: 'AMFI data synced and snapshots recomputed!', severity: 'success' });
        } catch (recomputeErr) {
          console.error('Auto-recompute failed:', recomputeErr);
          setSnackbar({
            open: true,
            message: 'AMFI synced but recompute failed. Please run manually.',
            severity: 'error',
          });
        } finally {
          setRecalcJobId(null);
        }
      } else {
        setSnackbar({ open: true, message: 'Error: ' + result.error, severity: 'error' });
      }
    } catch (e) {
      setSnackbar({ open: true, message: 'Error: ' + (e as Error).message, severity: 'error' });
    } finally {
      setIsUploadingAMFI(false);
    }
  };

  return (
    <>
      {failed && (
        <button className="text-warning-light" onClick={fetchAMFIData}>
          History unavailable. Retry
        </button>
      )}
      <div className="glass-card panel-body h-full">
        <div className="flex flex-col gap-3 h-full">
          <div className="flex items-center justify-between">
            <h2 className="panel-title flex items-center gap-2">
              <span className="p-1.5 bg-brand-secondary/10 rounded-lg text-brand-secondary-text">
                <FontAwesomeIcon icon={faChartPie} className="w-3.5 h-3.5" />
              </span>
              AMFI Classification
            </h2>
            <div className="flex items-center gap-2">
              {amfiStatus && !amfiStatus.needsUpdate && (
                <span className="text-xs text-positive-text">✓ Up to date</span>
              )}
              <ActionButton
                className="gap-2"
                onPress={() => setHistoryModalOpen(true)}
                isDisabled={amfiHistory.length === 0}
              >
                <Eye size={14} />
                History ({amfiHistory.length})
              </ActionButton>
            </div>
          </div>

          {/* Compact upload form */}
          <div className="flex flex-wrap items-center gap-2 bg-card-alt/40 p-2 rounded-xl border border-border-subtle">
            <Choice label="Year" value={amfiYear} onChange={(e) => setAmfiYear(Number(e.target.value))}>
              {Array.from({ length: new Date().getFullYear() - 2023 + 2 }, (_, idx) => 2023 + idx).map((y) => (
                <option value={y} key={y}>
                  {y}
                </option>
              ))}
            </Choice>

            <Choice label="Half" value={amfiHalf} onChange={(e) => setAmfiHalf(e.target.value as 'H1' | 'H2')}>
              <option value="H1">H1</option>
              <option value="H2">H2</option>
            </Choice>

            <div className="flex items-center gap-1 flex-1">
              <input
                accept=".xlsx, .xls"
                style={{ display: 'none' }}
                id="amfi-upload-file-card"
                type="file"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setAmfiFile(file);
                  if (file) {
                    const match = file.name.match(/(\d{4})/);
                    if (match) {
                      const year = parseInt(match[1], 10);
                      setAmfiYear(year);
                      const nameLower = file.name.toLowerCase();
                      if (nameLower.includes('jun') || nameLower.includes('30.06') || nameLower.includes('30-06')) {
                        setAmfiHalf('H1');
                      } else if (
                        nameLower.includes('dec') ||
                        nameLower.includes('31.12') ||
                        nameLower.includes('31-12')
                      ) {
                        setAmfiHalf('H2');
                      }
                    }
                  }
                }}
              />
              <label htmlFor="amfi-upload-file-card" className="flex-1">
                <span className="alpha-action gap-2 border border-border">
                  <CloudUpload size={14} />
                  {amfiFile ? amfiFile.name.slice(0, 8) + '...' : 'Select'}
                </span>
              </label>
              <ActionButton
                className="btn-gradient"
                onPress={handleUploadAMFI}
                isDisabled={!amfiFile || isUploadingAMFI || !!recalcJobId}
              >
                {isUploadingAMFI || recalcJobId ? <LoaderCircle size={14} className="animate-spin" /> : 'Upload'}
              </ActionButton>
            </div>
          </div>
        </div>
      </div>
      {/* History Modal */}
      <Dialog
        open={historyModalOpen}
        size="medium"
        onOpenChange={(next) => {
          if (!next) {
            setHistoryModalOpen(false);
          }
        }}
        title={
          <div className="flex flex-wrap items-center gap-2">
            <FontAwesomeIcon icon={faChartPie} className="text-brand-secondary-text" />
            AMFI Classification History
          </div>
        }
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <div className="flex items-center px-3 py-2 bg-muted border-b border-border sticky top-0 z-10">
            <div className="flex-1 text-xs font-semibold text-muted-foreground">Period</div>
            <div className="w-20 text-xs font-semibold text-muted-foreground text-center">Stocks</div>
            <div className="w-24 text-xs font-semibold text-muted-foreground text-right">Updated</div>
            <div className="w-10"></div>
          </div>

          <div className="max-h-[400px] overflow-y-auto">
            {amfiHistory.length > 0 ? (
              amfiHistory.map((h, index) => (
                <div
                  key={h.period}
                  className={`flex items-center px-3 py-2 border-b border-border-subtle ${index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'}`}
                >
                  <div className="flex-1 text-sm text-foreground font-medium">{h.period.replace('_', ' ')}</div>
                  <div className="w-20 text-xs text-muted-foreground text-center">{h.count}</div>
                  <div className="w-24 text-xs text-dim text-right">{new Date(h.updatedAt).toLocaleDateString()}</div>
                  <IconButton
                    className="text-loss"
                    onPress={async () => {
                      if (confirm(`Delete ${h.period.replace('_', ' ')} classification data?`)) {
                        const result = await deleteAMFIPeriod(h.period);
                        if (result.success) {
                          setSnackbar({ open: true, message: result.message || 'Deleted', severity: 'success' });
                          const [newHistory, newStatus] = await Promise.all([getAMFIHistory(), checkAMFIStatus()]);
                          setAmfiHistory(newHistory);
                          setAmfiStatus(newStatus);
                        } else {
                          setSnackbar({ open: true, message: result.error || 'Failed', severity: 'error' });
                        }
                      }
                    }}
                    aria-label="Delete"
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-dim text-sm">No AMFI history found.</div>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={() => setHistoryModalOpen(false)}>
            Close
          </ActionButton>
        </div>
      </Dialog>
      {/* Snackbar */}
      <Toast open={snackbar.open} onClose={() => setSnackbar({ ...snackbar, open: false })} duration={4000}>
        <Notice severity={snackbar.severity} onClose={() => setSnackbar({ ...snackbar, open: false })}>
          {snackbar.message}
        </Notice>
      </Toast>
    </>
  );
}
