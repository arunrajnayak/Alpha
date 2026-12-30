'use client';

import { IconButton } from '@/components/ui/IconButton';
import { RefreshCw, Eye, Plus, Trash2 } from 'lucide-react';
import { ActionButton, Field, Choice } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { MarketDatePicker } from '@/components/ui/MarketDatePicker';
import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidatePortfolioData } from '@/hooks/useQueries';
import { formatMarketDate } from '@/lib/tz';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBuilding } from '@fortawesome/free-solid-svg-icons';
import { deleteCorporateAction, addCorporateAction, syncCorporateActions } from '@/app/actions';

export interface CorporateActionDisplay {
  id: number;
  date: Date;
  symbol: string;
  type: string;
  ratio: number;
  source: string;
}

interface CorporateActionsCardProps {
  initialActions: CorporateActionDisplay[];
}

export default function CorporateActionsCard({ initialActions }: CorporateActionsCardProps) {
  const queryClient = useQueryClient();
  // Filter out SYMBOL_CHANGE as they are displayed in the Symbol Renames section
  const [actions, setActions] = useState(initialActions.filter((a) => a.type !== 'SYMBOL_CHANGE'));
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newAction, setNewAction] = useState({
    date: formatMarketDate(new Date(), 'yyyy-MM-dd'),
    symbol: '',
    type: 'SPLIT',
    ratio: '1',
    description: '',
  });

  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error';
  }>({ open: false, message: '', severity: 'success' });

  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: number | null }>({
    open: false,
    id: null,
  });

  const handleAddDialogClose = () => {
    setAddDialogOpen(false);
    setNewAction({
      date: formatMarketDate(new Date(), 'yyyy-MM-dd'),
      symbol: '',
      type: 'SPLIT',
      ratio: '1',
      description: '',
    });
  };

  const handleFormChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | { target: { name: string; value: string } }
  ) => {
    const { name, value } = e.target as { name: string; value: string };
    setNewAction((prev) => ({ ...prev, [name]: value }));
  };

  const handleSaveAction = async () => {
    try {
      if (
        !newAction.date ||
        !newAction.symbol.trim() ||
        !Number.isFinite(Number(newAction.ratio)) ||
        Number(newAction.ratio) <= 0
      ) {
        setSnackbar({ open: true, message: 'Enter a date, symbol and positive multiplier', severity: 'error' });
        return;
      }

      setIsSaving(true);
      await addCorporateAction({
        ...newAction,
        date: new Date(newAction.date),
      });

      void invalidatePortfolioData(queryClient);
      setSnackbar({ open: true, message: 'Corporate action added!', severity: 'success' });
      handleAddDialogClose();
      setTimeout(() => window.location.reload(), 1000);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setSnackbar({ open: true, message: 'Error: ' + errorMessage, severity: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = (id: number) => {
    setDeleteConfirm({ open: true, id });
  };

  const [isSyncing, setIsSyncing] = useState(false);

  const handleSync = async () => {
    try {
      setIsSyncing(true);
      const res = await syncCorporateActions();
      setSnackbar({
        open: true,
        message: res.message,
        severity: res.success ? 'success' : 'error',
      });
      if (res.actionsAdded > 0) {
        void invalidatePortfolioData(queryClient);
        setTimeout(() => window.location.reload(), 1200);
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setSnackbar({ open: true, message: 'Sync failed: ' + errorMessage, severity: 'error' });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteConfirm.id === null) return;

    try {
      await deleteCorporateAction(deleteConfirm.id);
      void invalidatePortfolioData(queryClient);
      setActions(actions.filter((a) => a.id !== deleteConfirm.id));
      setSnackbar({ open: true, message: 'Corporate action deleted!', severity: 'success' });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setSnackbar({ open: true, message: 'Error: ' + errorMessage, severity: 'error' });
    } finally {
      setDeleteConfirm({ open: false, id: null });
    }
  };

  return (
    <>
      <div className="glass-card panel-body h-full">
        <div className="flex flex-col gap-3 h-full">
          <div className="flex items-center justify-between">
            <h2 className="panel-title flex items-center gap-2">
              <span className="p-1.5 bg-success/10 rounded-lg text-gain">
                <FontAwesomeIcon icon={faBuilding} className="w-3.5 h-3.5" />
              </span>
              Corporate Actions
            </h2>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-dim">{actions.length} actions</span>
              <IconButton onPress={handleSync} isDisabled={isSyncing} aria-label="Sync Corporate Actions from Upstox">
                <RefreshCw size={16} />
              </IconButton>
            </div>
          </div>

          <div className="flex gap-2 mt-auto">
            <ActionButton className="gap-2 border border-border" onPress={() => setViewModalOpen(true)}>
              <Eye size={16} />
              View Details
            </ActionButton>
            <ActionButton className="btn-gradient" onPress={() => setAddDialogOpen(true)}>
              <Plus size={16} />
              Add Action
            </ActionButton>
          </div>
        </div>
      </div>
      {/* View Details Modal with Virtualized Table */}
      <Dialog
        open={viewModalOpen}
        size="medium"
        onOpenChange={(next) => {
          if (!next) {
            setViewModalOpen(false);
          }
        }}
        title={
          <div className="flex flex-wrap items-center gap-2">
            <FontAwesomeIcon icon={faBuilding} className="text-gain" />
            Corporate Actions ({actions.length})
          </div>
        }
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          {/* Sticky Header */}
          <div className="flex items-center px-3 py-2 bg-muted border-b border-border sticky top-0 z-10">
            <div className="w-20 text-xs font-semibold text-muted-foreground">Date</div>
            <div className="flex-1 text-xs font-semibold text-muted-foreground">Symbol</div>
            <div className="w-16 text-xs font-semibold text-muted-foreground">Type</div>
            <div className="w-12 text-xs font-semibold text-muted-foreground text-right">Ratio</div>
            <div className="w-10"></div>
          </div>

          <div className="max-h-[400px] overflow-y-auto">
            {actions.length > 0 ? (
              actions.map((action, index) => (
                <div
                  key={action.id}
                  className={`flex items-center px-3 py-2 border-b border-border-subtle ${index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'}`}
                >
                  <div className="w-20 text-xs text-muted-foreground">
                    {formatMarketDate(new Date(action.date), 'dd MMM yy')}
                  </div>
                  <div className="flex-1 min-w-0 font-semibold text-sm text-foreground flex items-center gap-1.5">
                    <span>{action.symbol}</span>
                    {action.source && action.source !== 'MANUAL' && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-accent/70 text-subtle">
                        {action.source}
                      </span>
                    )}
                  </div>
                  <div className="w-16">
                    <span
                      className={`
                                        inline-flex items-center px-1.5 py-0.5 rounded text-xs font-bold
                                        ${
                                          action.type === 'SPLIT'
                                            ? 'bg-primary/10 text-primary-text'
                                            : action.type === 'BONUS'
                                              ? 'bg-success/10 text-gain'
                                              : 'bg-caution/10 text-caution-text'
                                        }
                                    `}
                    >
                      {action.type}
                    </span>
                  </div>
                  <div className="w-12 text-xs text-subtle text-right">{action.ratio}x</div>
                  <IconButton className="text-loss" onPress={() => handleDeleteClick(action.id)} aria-label="Delete">
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-dim text-sm">No corporate actions found.</div>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={() => setViewModalOpen(false)}>
            Close
          </ActionButton>
        </div>
      </Dialog>
      {/* Add Corporate Action Dialog */}
      <Dialog
        open={addDialogOpen}
        size="default"
        onOpenChange={(next) => {
          if (!next) handleAddDialogClose();
        }}
        title={<div className="flex flex-wrap items-center gap-2">Add Corporate Action</div>}
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <div className="grid gap-4 pt-2">
            <div className="min-w-0 text-sm">
              <MarketDatePicker
                label="Date"
                value={newAction.date || null}
                onChange={(value) => handleFormChange({ target: { name: 'date', value: value ?? '' } })}
              />
            </div>

            <Field
              label="Symbol"
              value={newAction.symbol}
              name="symbol"
              onChange={(e) => handleFormChange({ target: { name: 'symbol', value: e.target.value.toUpperCase() } })}
            />

            <Choice label="Type" value={newAction.type} onChange={handleFormChange} name="type">
              <option value="SPLIT">SPLIT</option>
              <option value="BONUS">BONUS</option>
            </Choice>

            <Field
              label="Ratio (Multiplier)"
              value={newAction.ratio}
              name="ratio"
              type="number"
              onChange={handleFormChange}
              helperText={
                Number(newAction.ratio) > 0
                  ? `100 shares → ${100 * Number(newAction.ratio)} shares`
                  : 'Enter a positive multiplier'
              }
              step="any"
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={handleAddDialogClose}>
            Cancel
          </ActionButton>
          <ActionButton className="btn-gradient" onPress={handleSaveAction} isDisabled={isSaving}>
            {isSaving ? 'Saving...' : 'Add'}
          </ActionButton>
        </div>
      </Dialog>
      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteConfirm.open}
        size="default"
        onOpenChange={(next) => {
          if (!next) {
            setDeleteConfirm({ open: false, id: null });
          }
        }}
        title={<div className="flex flex-wrap items-center gap-2">Delete Action?</div>}
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <p className="text-muted-foreground text-sm">Are you sure you want to delete this corporate action?</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={() => setDeleteConfirm({ open: false, id: null })}>
            Cancel
          </ActionButton>
          <ActionButton className="gap-2 text-loss" onPress={handleConfirmDelete}>
            Delete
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
