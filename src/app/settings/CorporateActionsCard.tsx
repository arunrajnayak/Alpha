'use client';

import CountBadge from '@/components/ui/CountBadge';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidatePortfolioData } from '@/hooks/useQueries';
import { format } from 'date-fns';
import { Button, Description, Input, Label, ListBox, Select, TextField } from '@heroui/react';
import { Building2, Eye, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { AlphaAlertDialog, AlphaModal } from '@/components/ui/AlphaModal';
import { notify } from '@/components/ui/toast';
import { InteractiveCard } from '@/components/ui/MotionPrimitives';
import { deleteCorporateAction, addCorporateAction, syncCorporateActions } from '@/app/actions';
import { useLiveData } from '@/context/LiveDataContext';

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
    const { privacyMode } = useLiveData();
    const queryClient = useQueryClient();
    const [actions, setActions] = useState(initialActions.filter((a) => a.type !== 'SYMBOL_CHANGE'));
    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [newAction, setNewAction] = useState(() => ({
        date: format(new Date(), 'yyyy-MM-dd'),
        symbol: '',
        type: 'SPLIT',
        ratio: '1',
        description: '',
    }));

    const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: number | null }>({
        open: false,
        id: null,
    });

    const handleAddDialogClose = () => {
        setAddDialogOpen(false);
        setNewAction({
            date: format(new Date(), 'yyyy-MM-dd'),
            symbol: '',
            type: 'SPLIT',
            ratio: '1',
            description: '',
        });
    };

    const handleSaveAction = async () => {
        try {
            if (
                !newAction.date ||
                !newAction.symbol.trim() ||
                !Number.isFinite(Number(newAction.ratio)) ||
                Number(newAction.ratio) <= 0
            ) {
                notify.error('Enter a date, symbol and positive multiplier');
                return;
            }

            setIsSaving(true);
            await addCorporateAction({
                ...newAction,
                date: new Date(newAction.date),
            });

            void invalidatePortfolioData(queryClient);
            notify.success('Corporate action added!');
            handleAddDialogClose();
            setTimeout(() => window.location.reload(), 1000);
        } catch (error: unknown) {
            notify.error('Error: ' + (error instanceof Error ? error.message : String(error)));
        } finally {
            setIsSaving(false);
        }
    };

    const handleSync = async () => {
        try {
            setIsSyncing(true);
            const res = await syncCorporateActions();
            if (res.success) notify.success(res.message);
            else notify.error(res.message);
            if (res.actionsAdded > 0) {
                void invalidatePortfolioData(queryClient);
                setTimeout(() => window.location.reload(), 1200);
            }
        } catch (error: unknown) {
            notify.error('Sync failed: ' + (error instanceof Error ? error.message : String(error)));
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
            notify.success('Corporate action deleted!');
        } catch (error: unknown) {
            notify.error('Error: ' + (error instanceof Error ? error.message : String(error)));
        } finally {
            setDeleteConfirm({ open: false, id: null });
        }
    };

    return (
        <>
            <InteractiveCard className="glass-card panel-body h-full">
                <div className="flex flex-col gap-2 md:gap-3 h-full">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="panel-title flex items-center gap-2">
                            <span className="p-1.5 bg-success/10 rounded-lg text-gain">
                                <Building2 className="size-3.5" aria-hidden />
                            </span>
                            Corporate Actions
                        </h2>
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs text-dim">{actions.length} actions</span>
                            <Button
                                isIconOnly
                                size="sm"
                                variant="ghost"
                                onPress={() => void handleSync()}
                                isDisabled={isSyncing}
                                aria-label="Sync Corporate Actions from Upstox"
                                className={`min-h-7 min-w-7 ${isSyncing ? 'text-chart-7-text' : 'text-axis hover:text-chart-7-text'}`}
                            >
                                <RefreshCw className={`size-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden />
                            </Button>
                        </div>
                    </div>

                    <p className="text-xs text-dim">
                        Track splits, bonuses, and other corporate actions.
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
                                Add Action
                            </Button>
                        )}
                    </div>
                </div>
            </InteractiveCard>

            {/* View Details Modal */}
            <AlphaModal
                open={viewModalOpen}
                onClose={() => setViewModalOpen(false)}
                size="md"
                maxWidthClass="max-w-lg"
                mobileSheet
                title={
                    <span className="flex items-center gap-2">
                        <Building2 className="size-4 text-gain" aria-hidden />
                        Corporate Actions <CountBadge>{actions.length}</CountBadge>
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
                    <div className="w-20 text-xs font-semibold text-muted-foreground">Date</div>
                    <div className="flex-1 text-xs font-semibold text-muted-foreground">Symbol</div>
                    <div className="w-16 text-xs font-semibold text-muted-foreground">Type</div>
                    <div className="w-12 text-xs font-semibold text-muted-foreground text-right">Ratio</div>
                    {!privacyMode && <div className="w-10" />}
                </div>

                <div className="max-h-[400px] overflow-y-auto scroll-fade-y scroll-fade-[16px]">
                    {actions.length > 0 ? (
                        actions.map((action, index) => (
                            <div
                                key={action.id}
                                className={`flex items-center px-2 py-1 max-md:min-h-11 max-md:wrap-anywhere md:px-3 md:py-2 border-b border-border-subtle ${
                                    index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'
                                }`}
                            >
                                <div className="w-20 text-xs text-muted-foreground tabular-nums">
                                    {format(new Date(action.date), 'dd MMM yy')}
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
                                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-bold ${
                                            action.type === 'SPLIT'
                                                ? 'bg-primary/10 text-primary-text'
                                                : action.type === 'BONUS'
                                                ? 'bg-success/10 text-gain'
                                                : 'bg-caution/10 text-caution-text'
                                        }`}
                                    >
                                        {action.type}
                                    </span>
                                </div>
                                <div className="w-12 text-xs text-subtle text-right tabular-nums">
                                    {action.ratio}x
                                </div>
                                {!privacyMode && (
                                    <Button
                                        isIconOnly
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Delete ${action.symbol}`}
                                        onPress={() => setDeleteConfirm({ open: true, id: action.id })}
                                        className="text-dim hover:text-destructive ml-1 min-h-8 min-w-8"
                                    >
                                        <Trash2 className="size-4" aria-hidden />
                                    </Button>
                                )}
                            </div>
                        ))
                    ) : (
                        <div className="text-center py-8 text-dim text-sm">No corporate actions found.</div>
                    )}
                </div>
            </AlphaModal>

            {/* Add Corporate Action Dialog */}
            <AlphaModal
                open={addDialogOpen}
                onClose={handleAddDialogClose}
                size="sm"
                maxWidthClass="max-w-md"
                title="Add Corporate Action"
                footer={
                    <>
                        <Button variant="ghost" size="sm" onPress={handleAddDialogClose}>
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            size="sm"
                            isDisabled={isSaving}
                            onPress={() => void handleSaveAction()}
                            className="btn-gradient"
                        >
                            {isSaving ? 'Saving...' : 'Add'}
                        </Button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    <TextField className="w-full">
                        <Label className="text-xs text-axis">Date</Label>
                        <Input
                            type="date"
                            name="date"
                            value={newAction.date}
                            onChange={(e) => setNewAction((p) => ({ ...p, date: e.target.value }))}
                            className="alpha-field bg-glass-fill border border-border text-highlight"
                        />
                    </TextField>

                    <TextField className="w-full">
                        <Label className="text-xs text-axis">Symbol</Label>
                        <Input
                            name="symbol"
                            value={newAction.symbol}
                            onChange={(e) =>
                                setNewAction((p) => ({ ...p, symbol: e.target.value.toUpperCase() }))
                            }
                            placeholder="e.g. RELIANCE"
                            className="alpha-field bg-glass-fill border border-border text-highlight font-mono"
                        />
                    </TextField>

                    <Select
                        aria-label="Type"
                        selectedKey={newAction.type}
                        onSelectionChange={(key) => {
                            if (key != null) setNewAction((p) => ({ ...p, type: String(key) }));
                        }}
                        className="w-full"
                    >
                        <Label className="text-xs text-axis">Type</Label>
                        <Select.Trigger className="bg-glass-fill border border-border text-highlight h-9 px-3">
                            <Select.Value />
                            <Select.Indicator />
                        </Select.Trigger>
                        <Select.Popover className="alpha-popover">
                            <ListBox>
                                <ListBox.Item id="SPLIT" textValue="SPLIT">SPLIT</ListBox.Item>
                                <ListBox.Item id="BONUS" textValue="BONUS">BONUS</ListBox.Item>
                            </ListBox>
                        </Select.Popover>
                    </Select>

                    <TextField className="w-full">
                        <Label className="text-xs text-axis">Ratio (Multiplier)</Label>
                        <Input
                            name="ratio"
                            type="number"
                            value={newAction.ratio}
                            onChange={(e) => setNewAction((p) => ({ ...p, ratio: e.target.value }))}
                            className="alpha-field bg-glass-fill border border-border text-highlight tabular-nums"
                        />
                        <Description className="text-xs text-dim">
                            {Number(newAction.ratio) > 0
                                ? `100 shares → ${100 * Number(newAction.ratio)} shares`
                                : 'Enter a positive multiplier'}
                        </Description>
                    </TextField>
                </div>
            </AlphaModal>

            <AlphaAlertDialog
                open={deleteConfirm.open}
                onClose={() => setDeleteConfirm({ open: false, id: null })}
                onConfirm={handleConfirmDelete}
                title="Delete Action?"
                description="Are you sure you want to delete this corporate action?"
                confirmLabel="Delete"
                status="danger"
            />
        </>
    );
}
