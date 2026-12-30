'use client';

import { ArrowLeftRight, Eye, Plus, Trash2 } from 'lucide-react';
import { ActionButton, Field } from '@/components/ui/Controls';
import { IconButton } from '@/components/ui/IconButton';
import { Dialog } from '@/components/ui/Dialog';
import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { useState } from 'react';
import { format } from 'date-fns';

import { addSymbolMapping, deleteSymbolMapping } from '@/app/actions/symbol-mappings';

export interface SymbolMappingDisplay {
  id: number;
  oldSymbol: string;
  newSymbol: string;
  createdAt: Date;
}

interface SymbolMappingsCardProps {
  initialMappings: SymbolMappingDisplay[];
}

export default function SymbolMappingsCard({ initialMappings }: SymbolMappingsCardProps) {
  const [mappings, setMappings] = useState(initialMappings);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [newMapping, setNewMapping] = useState({ oldSymbol: '', newSymbol: '' });

  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error';
  }>({ open: false, message: '', severity: 'success' });

  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: number | null; symbol: string }>({
    open: false,
    id: null,
    symbol: '',
  });

  const handleAddDialogClose = () => {
    setAddDialogOpen(false);
    setNewMapping({ oldSymbol: '', newSymbol: '' });
  };

  const handleSaveMapping = async () => {
    if (!newMapping.oldSymbol || !newMapping.newSymbol) {
      setSnackbar({ open: true, message: 'Both old and new symbols are required', severity: 'error' });
      return;
    }

    setIsSaving(true);
    try {
      const result = await addSymbolMapping(newMapping.oldSymbol, newMapping.newSymbol);

      if (result.success) {
        setSnackbar({ open: true, message: 'Symbol mapping added!', severity: 'success' });
        handleAddDialogClose();
        setTimeout(() => window.location.reload(), 1000);
      } else {
        setSnackbar({ open: true, message: result.error || 'Failed to add mapping', severity: 'error' });
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setSnackbar({ open: true, message: 'Error: ' + errorMessage, severity: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = (id: number, oldSymbol: string) => {
    setDeleteConfirm({ open: true, id, symbol: oldSymbol });
  };

  const handleConfirmDelete = async () => {
    if (deleteConfirm.id === null) return;

    try {
      const result = await deleteSymbolMapping(deleteConfirm.id);
      if (result.success) {
        setMappings(mappings.filter((m) => m.id !== deleteConfirm.id));
        setSnackbar({ open: true, message: 'Symbol mapping deleted!', severity: 'success' });
      } else {
        setSnackbar({ open: true, message: result.error || 'Failed to delete', severity: 'error' });
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setSnackbar({ open: true, message: 'Error: ' + errorMessage, severity: 'error' });
    } finally {
      setDeleteConfirm({ open: false, id: null, symbol: '' });
    }
  };

  return (
    <>
      <div className="glass-card panel-body h-full">
        <div className="flex flex-col gap-3 h-full">
          <div className="flex items-center justify-between">
            <h2 className="panel-title flex items-center gap-2">
              <span className="p-1.5 bg-warning/10 rounded-lg text-warning-text">
                <ArrowLeftRight size={16} />
              </span>
              Symbol Renames
            </h2>
            <span className="text-xs text-dim">{mappings.length} mappings</span>
          </div>

          <div className="flex gap-2 mt-auto">
            <ActionButton className="gap-2 border border-border" onPress={() => setViewModalOpen(true)}>
              <Eye size={16} />
              View Details
            </ActionButton>
            <ActionButton className="btn-gradient" onPress={() => setAddDialogOpen(true)}>
              <Plus size={16} />
              Add Mapping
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
            <ArrowLeftRight size={16} />
            Symbol Renames ({mappings.length})
          </div>
        }
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          {/* Sticky Header */}
          <div className="flex items-center px-3 py-2 bg-muted border-b border-border sticky top-0 z-10">
            <div className="flex-1 text-xs font-semibold text-muted-foreground">Old Symbol</div>
            <div className="px-2"></div>
            <div className="flex-1 text-xs font-semibold text-muted-foreground">New Symbol</div>
            <div className="text-xs font-semibold text-muted-foreground w-20 text-right">Added</div>
            <div className="w-10"></div>
          </div>

          <div className="max-h-[400px] overflow-y-auto">
            {mappings.length > 0 ? (
              mappings.map((mapping, index) => (
                <div
                  key={mapping.id}
                  className={`flex items-center px-3 py-2 border-b border-border-subtle ${index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'}`}
                >
                  <div className="flex-1 min-w-0">
                    <span className="font-mono text-xs text-loss bg-destructive/10 px-1.5 py-0.5 rounded">
                      {mapping.oldSymbol}
                    </span>
                  </div>
                  <div className="px-2 text-dim text-xs">→</div>
                  <div className="flex-1 min-w-0">
                    <span className="font-mono text-xs text-positive-text bg-positive/10 px-1.5 py-0.5 rounded font-semibold">
                      {mapping.newSymbol}
                    </span>
                  </div>
                  <div className="text-xs text-disabled w-20 text-right">
                    {format(new Date(mapping.createdAt), 'dd MMM yy')}
                  </div>
                  <IconButton
                    className="text-loss"
                    onPress={() => handleDeleteClick(mapping.id, mapping.oldSymbol)}
                    aria-label="Delete"
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-dim text-sm">No symbol mappings found.</div>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={() => setViewModalOpen(false)}>
            Close
          </ActionButton>
        </div>
      </Dialog>
      {/* Add Symbol Mapping Dialog */}
      <Dialog
        open={addDialogOpen}
        size="default"
        onOpenChange={(next) => {
          if (!next) handleAddDialogClose();
        }}
        title={<div className="flex flex-wrap items-center gap-2">Add Symbol Mapping</div>}
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <div className="grid gap-4 pt-2">
            <Field
              label="Old Symbol"
              value={newMapping.oldSymbol}
              onChange={(e) => setNewMapping({ ...newMapping, oldSymbol: e.target.value.toUpperCase() })}
            />

            <div className="flex justify-center">
              <span className="text-xl text-dim">↓</span>
            </div>

            <Field
              label="New Symbol"
              value={newMapping.newSymbol}
              onChange={(e) => setNewMapping({ ...newMapping, newSymbol: e.target.value.toUpperCase() })}
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={handleAddDialogClose}>
            Cancel
          </ActionButton>
          <ActionButton
            className="btn-gradient"
            onPress={handleSaveMapping}
            isDisabled={isSaving || !newMapping.oldSymbol || !newMapping.newSymbol}
          >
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
            setDeleteConfirm({ open: false, id: null, symbol: '' });
          }
        }}
        title={<div className="flex flex-wrap items-center gap-2">Delete Mapping?</div>}
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <p className="text-muted-foreground text-sm">
            Delete mapping for <strong className="text-foreground">{deleteConfirm.symbol}</strong>?
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={() => setDeleteConfirm({ open: false, id: null, symbol: '' })}>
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
