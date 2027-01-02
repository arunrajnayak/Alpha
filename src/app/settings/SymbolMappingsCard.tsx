'use client';

import CountBadge from '@/components/ui/CountBadge';
import { useState } from 'react';
import { format } from 'date-fns';
import { Button, Input, Label, TextField } from '@heroui/react';
import { ArrowLeftRight, Eye, Plus, Trash2 } from 'lucide-react';
import { AlphaAlertDialog, AlphaModal } from '@/components/ui/AlphaModal';
import { notify } from '@/components/ui/toast';
import { InteractiveCard } from '@/components/ui/MotionPrimitives';
import { addSymbolMapping, deleteSymbolMapping } from '@/app/actions/symbol-mappings';
import { useLiveData } from '@/context/LiveDataContext';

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
    const { privacyMode } = useLiveData();
    const [mappings, setMappings] = useState(initialMappings);
    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [newMapping, setNewMapping] = useState({ oldSymbol: '', newSymbol: '' });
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
            notify.error('Both old and new symbols are required');
            return;
        }

        setIsSaving(true);
        try {
            const result = await addSymbolMapping(newMapping.oldSymbol, newMapping.newSymbol);
            if (result.success) {
                notify.success('Symbol mapping added!');
                handleAddDialogClose();
                setTimeout(() => window.location.reload(), 1000);
            } else {
                notify.error(result.error || 'Failed to add mapping');
            }
        } catch (error: unknown) {
            notify.error('Error: ' + (error instanceof Error ? error.message : String(error)));
        } finally {
            setIsSaving(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (deleteConfirm.id === null) return;
        try {
            const result = await deleteSymbolMapping(deleteConfirm.id);
            if (result.success) {
                setMappings(mappings.filter((m) => m.id !== deleteConfirm.id));
                notify.success('Symbol mapping deleted!');
            } else {
                notify.error(result.error || 'Failed to delete');
            }
        } catch (error: unknown) {
            notify.error('Error: ' + (error instanceof Error ? error.message : String(error)));
        } finally {
            setDeleteConfirm({ open: false, id: null, symbol: '' });
        }
    };

    return (
        <>
            <InteractiveCard className="glass-card panel-body h-full">
                <div className="flex flex-col gap-2 md:gap-3 h-full">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="panel-title flex items-center gap-2">
                            <span className="p-1.5 bg-warning/10 rounded-lg text-warning-text">
                                <ArrowLeftRight className="size-4" aria-hidden />
                            </span>
                            Symbol Renames
                        </h2>
                        <span className="text-xs text-dim">{mappings.length} mappings</span>
                    </div>

                    <p className="text-xs text-dim">
                        Map old stock symbols to their new names after corporate actions.
                    </p>

                    <div className="flex gap-2 mt-auto">
                        <Button
                            variant="outline"
                            size="sm"
                            onPress={() => setViewModalOpen(true)}
                            className="flex-1 h-9 text-xs border-border text-axis"
                        >
                            <Eye className="size-3.5" aria-hidden />
                            View Details
                        </Button>
                        {!privacyMode && (
                            <Button
                                variant="primary"
                                size="sm"
                                onPress={() => setAddDialogOpen(true)}
                                className="flex-1 btn-gradient h-9 text-xs"
                            >
                                <Plus className="size-3.5" aria-hidden />
                                Add Mapping
                            </Button>
                        )}
                    </div>
                </div>
            </InteractiveCard>

            <AlphaModal
                open={viewModalOpen}
                onClose={() => setViewModalOpen(false)}
                size="md"
                maxWidthClass="max-w-lg"
                mobileSheet
                title={
                    <span className="flex items-center gap-2">
                        <ArrowLeftRight className="size-4 text-warning" aria-hidden />
                        Symbol Renames <CountBadge>{mappings.length}</CountBadge>
                    </span>
                }
                bodyClassName="p-0"
                footer={
                    <Button variant="ghost" size="sm" onPress={() => setViewModalOpen(false)}>
                        Close
                    </Button>
                }
            >
                <div className="flex items-center px-2 py-1.5 md:px-3 md:py-2 bg-muted border-b border-border sticky top-0 z-10">
                    <div className="flex-1 text-xs font-semibold text-muted-foreground">Old Symbol</div>
                    <div className="px-2" />
                    <div className="flex-1 text-xs font-semibold text-muted-foreground">New Symbol</div>
                    <div className="text-xs font-semibold text-muted-foreground w-20 text-right">Added</div>
                    {!privacyMode && <div className="w-10" />}
                </div>

                <div className="max-h-[400px] overflow-y-auto scroll-fade-y scroll-fade-[16px]">
                    {mappings.length > 0 ? (
                        mappings.map((mapping, index) => (
                            <div
                                key={mapping.id}
                                className={`flex items-center px-2 py-1 max-md:min-h-11 max-md:wrap-anywhere md:px-3 md:py-2 border-b border-border-subtle ${
                                    index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'
                                }`}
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
                                <div className="text-xs text-disabled w-20 text-right tabular-nums">
                                    {format(new Date(mapping.createdAt), 'dd MMM yy')}
                                </div>
                                {!privacyMode && (
                                    <Button
                                        isIconOnly
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Delete ${mapping.oldSymbol}`}
                                        onPress={() =>
                                            setDeleteConfirm({ open: true, id: mapping.id, symbol: mapping.oldSymbol })
                                        }
                                        className="text-dim hover:text-destructive ml-1 min-h-8 min-w-8"
                                    >
                                        <Trash2 className="size-4" aria-hidden />
                                    </Button>
                                )}
                            </div>
                        ))
                    ) : (
                        <div className="text-center py-8 text-dim text-sm">No symbol mappings found.</div>
                    )}
                </div>
            </AlphaModal>

            <AlphaModal
                open={addDialogOpen}
                onClose={handleAddDialogClose}
                size="sm"
                maxWidthClass="max-w-md"
                title="Add Symbol Mapping"
                footer={
                    <>
                        <Button variant="ghost" size="sm" onPress={handleAddDialogClose}>
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            isDisabled={isSaving || !newMapping.oldSymbol || !newMapping.newSymbol}
                            onPress={() => void handleSaveMapping()}
                            className="btn-gradient"
                        >
                            {isSaving ? 'Saving...' : 'Add'}
                        </Button>
                    </>
                }
            >
                <div className="flex flex-col gap-2 md:gap-3">
                    <TextField className="w-full">
                        <Label className="text-xs text-axis">Old Symbol</Label>
                        <Input
                            value={newMapping.oldSymbol}
                            onChange={(e) =>
                                setNewMapping({ ...newMapping, oldSymbol: e.target.value.toUpperCase() })
                            }
                            className="alpha-field bg-glass-fill border border-border text-highlight font-mono"
                        />
                    </TextField>

                    <div className="flex justify-center text-lg text-dim">↓</div>

                    <TextField className="w-full">
                        <Label className="text-xs text-axis">New Symbol</Label>
                        <Input
                            value={newMapping.newSymbol}
                            onChange={(e) =>
                                setNewMapping({ ...newMapping, newSymbol: e.target.value.toUpperCase() })
                            }
                            className="alpha-field bg-glass-fill border border-border text-highlight font-mono"
                        />
                    </TextField>
                </div>
            </AlphaModal>

            <AlphaAlertDialog
                open={deleteConfirm.open}
                onClose={() => setDeleteConfirm({ open: false, id: null, symbol: '' })}
                onConfirm={handleConfirmDelete}
                title="Delete Mapping?"
                description={
                    <>
                        Delete mapping for <strong className="text-foreground">{deleteConfirm.symbol}</strong>?
                    </>
                }
                confirmLabel="Delete"
                status="danger"
            />
        </>
    );
}
