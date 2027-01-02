'use client';

import CountBadge from '@/components/ui/CountBadge';
import { useState, useEffect } from 'react';
import { Button, Spinner, Tooltip } from '@heroui/react';
import { ArrowUpDown, CloudUpload, Eye, Leaf } from 'lucide-react';
import { AlphaAlertDialog, AlphaModal } from '@/components/ui/AlphaModal';
import { notify } from '@/components/ui/toast';
import { InteractiveCard } from '@/components/ui/MotionPrimitives';
import {
    uploadDividendsAction,
    getDividendEntriesAction,
    deleteDividendByIdAction,
    setTransferWatermarkAction,
} from '@/app/actions/dividends';
import { formatCurrency } from '@/lib/format';
import { useLiveData } from '@/context/LiveDataContext';

interface DividendEntry {
    id: number;
    isin: string;
    symbol: string | null;
    exDate: Date;
    amount: number;
    fiscalYear: string;
    quarter: string | null;
    transferredBack: boolean;
}

const fmtDate = (d: Date) =>
    new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });

export default function DividendsCard() {
    const { privacyMode } = useLiveData();
    const [file, setFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [entries, setEntries] = useState<DividendEntry[]>([]);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
    const [failed, setFailed] = useState(false);

    const sorted = [...entries].sort(
        (a, b) => new Date(a.exDate).getTime() - new Date(b.exDate).getTime()
    );

    const watermarkIdx = (() => {
        let last = -1;
        sorted.forEach((e, i) => {
            if (e.transferredBack) last = i;
        });
        return last;
    })();

    const fetchEntries = async () => {
        try {
            const rows = await getDividendEntriesAction();
            setFailed(false);
            setEntries(rows);
        } catch (e) {
            setFailed(true);
            console.error('Failed to fetch dividend entries', e);
        }
    };

    useEffect(() => {
        let active = true;
        getDividendEntriesAction()
            .then((rows) => {
                if (!active) return;
                setFailed(false);
                setEntries(rows);
            })
            .catch((e) => {
                if (!active) return;
                setFailed(true);
                console.error('Failed to fetch dividend entries', e);
            });
        return () => {
            active = false;
        };
    }, []);

    const handleUpload = async () => {
        if (!file) return;
        setIsUploading(true);
        const toastId = notify.info('Parsing dividend data…', { isLoading: true, timeout: 0 });
        try {
            const fd = new FormData();
            fd.append('file', file);
            const result = await uploadDividendsAction(fd);
            notify.update(toastId, result.message, result.success ? 'success' : 'error', {
                isLoading: false,
            });
            if (result.success) {
                setFile(null);
                await fetchEntries();
            }
        } catch (e) {
            notify.update(
                toastId,
                `Upload failed: ${e instanceof Error ? e.message : 'Unknown error'}`,
                'error',
                { isLoading: false }
            );
        } finally {
            setIsUploading(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (deleteTarget === null) return;
        const result = await deleteDividendByIdAction(deleteTarget);
        if (result.success) notify.success(result.message);
        else notify.error(result.message);
        if (result.success) {
            await fetchEntries();
            if (entries.length <= 1) setHistoryModalOpen(false);
        }
        setDeleteTarget(null);
    };

    const handleRowClick = async (row: DividendEntry, idx: number) => {
        if (isUpdating) return;
        setIsUpdating(true);

        let cutoffIso: string | null;
        if (!row.transferredBack) {
            cutoffIso = new Date(row.exDate).toISOString();
        } else if (idx === 0) {
            cutoffIso = null;
        } else {
            cutoffIso = new Date(sorted[idx - 1].exDate).toISOString();
        }

        setEntries((prev) =>
            prev.map((e) => ({
                ...e,
                transferredBack: cutoffIso
                    ? new Date(e.exDate).getTime() <= new Date(cutoffIso).getTime()
                    : false,
            }))
        );

        const result = await setTransferWatermarkAction(cutoffIso);
        if (!result.success) {
            await fetchEntries();
            notify.error(result.message);
        }
        setIsUpdating(false);
    };

    const handleClearWatermark = async () => {
        if (isUpdating) return;
        setIsUpdating(true);
        setEntries((prev) => prev.map((e) => ({ ...e, transferredBack: false })));
        await setTransferWatermarkAction(null);
        setIsUpdating(false);
    };

    const transferred = sorted.filter((e) => e.transferredBack).reduce((s, e) => s + e.amount, 0);
    const pending = sorted.filter((e) => !e.transferredBack).reduce((s, e) => s + e.amount, 0);

    return (
        <>
            {failed && (
                <button className="text-warning-light text-xs mb-1" onClick={fetchEntries}>
                    History unavailable. Retry
                </button>
            )}
            <InteractiveCard className="glass-card panel-body flex flex-col justify-between h-full min-h-36 md:min-h-[180px]">
                <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-chart-6/20 to-chart-6/5 flex items-center justify-center shrink-0">
                                <Leaf className="size-5 text-chart-6-text" aria-hidden />
                            </div>
                            <div>
                                <div className="text-sm font-bold text-foreground">Dividends</div>
                                <div className="text-xs text-muted-foreground">
                                    Upload Zerodha Tax P&amp;L statement (.xlsx)
                                </div>
                            </div>
                        </div>
                        <Button
                            variant="ghost"
                            size="sm"
                            onPress={() => setHistoryModalOpen(true)}
                            isDisabled={entries.length === 0}
                            className="text-axis text-xs h-7 min-h-7 px-2"
                        >
                            <Eye className="size-3.5" aria-hidden />
                            Entries <CountBadge>{entries.length}</CountBadge>
                        </Button>
                    </div>

                    {!privacyMode && (
                        <div className="flex flex-col sm:flex-row gap-3">
                            <label className="flex-1 cursor-pointer">
                                <input
                                    type="file"
                                    accept=".xlsx,.xls"
                                    className="hidden"
                                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                                />
                                <div
                                    className={`h-10 px-4 flex items-center gap-2 rounded-lg border text-sm transition-colors ${
                                        file
                                            ? 'border-chart-6/50 bg-chart-6/10 text-chart-6-light'
                                            : 'border-border bg-glass-fill text-muted-foreground hover:border-highlight/20'
                                    }`}
                                >
                                    <CloudUpload className="size-4 shrink-0" aria-hidden />
                                    <span className="truncate">
                                        {file ? file.name : 'Select taxpnl-…xlsx file'}
                                    </span>
                                </div>
                            </label>

                            <Button
                                variant="primary"
                                isDisabled={!file || isUploading}
                                onPress={() => void handleUpload()}
                                className="h-10 px-5 text-xs font-semibold"
                                style={{ background: file && !isUploading ? 'var(--chart-6)' : undefined }}
                            >
                                {isUploading ? <Spinner size="sm" color="current" /> : 'Upload'}
                            </Button>
                        </div>
                    )}
                </div>
            </InteractiveCard>

            <AlphaModal
                open={historyModalOpen}
                onClose={() => setHistoryModalOpen(false)}
                size="md"
                maxWidthClass="max-w-lg"
                mobileSheet
                bodyClassName="p-0"
                title={
                    <div className="flex items-center justify-between gap-2 w-full">
                        <span className="flex items-center gap-2">
                            <Leaf className="size-4 text-chart-6-text" aria-hidden />
                            Dividend Entries
                        </span>
                        {!privacyMode && watermarkIdx >= 0 && (
                            <Tooltip delay={150}>
                                <Tooltip.Trigger>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onPress={() => void handleClearWatermark()}
                                        isDisabled={isUpdating}
                                        className="text-dim text-xs h-7 min-h-7 px-2"
                                    >
                                        Clear
                                    </Button>
                                </Tooltip.Trigger>
                                <Tooltip.Content className="alpha-popover text-xs px-2.5 py-1.5">
                                    Clear transfer watermark
                                </Tooltip.Content>
                            </Tooltip>
                        )}
                    </div>
                }
                footer={
                    <div className="flex items-center justify-between w-full">
                        <span className="text-[11px] text-disabled">Right-click a row to delete it</span>
                        <Button variant="ghost" size="sm" onPress={() => setHistoryModalOpen(false)}>
                            Close
                        </Button>
                    </div>
                }
            >
                <div className="flex items-center px-2 py-1.5 md:px-3 md:py-2 bg-muted border-b border-border sticky top-0 z-10">
                    <div className="w-20 text-xs font-semibold text-muted-foreground">Ex-Date</div>
                    <div className="flex-1 text-xs font-semibold text-muted-foreground">Symbol / ISIN</div>
                    <div className="w-16 text-xs font-semibold text-muted-foreground">Period</div>
                    <div className="w-20 text-xs font-semibold text-muted-foreground text-right">Amount</div>
                    <div className="w-12 text-xs font-semibold text-dim flex justify-center">
                        <ArrowUpDown className="size-3.5" aria-hidden />
                    </div>
                </div>

                <div className="overflow-y-auto scroll-fade-y scroll-fade-[16px]" style={{ maxHeight: 'calc(85vh - 200px)' }}>
                    {sorted.length === 0 ? (
                        <div className="text-center py-8 text-dim text-sm">No dividend entries found.</div>
                    ) : (
                        sorted.map((row, idx) => {
                            const isLast = idx === sorted.length - 1;
                            const isWatermarkEdge = idx === watermarkIdx;

                            return (
                                <div key={row.id}>
                                    <div
                                        onClick={() => void handleRowClick(row, idx)}
                                        onContextMenu={(e) => {
                                            if (!privacyMode) {
                                                e.preventDefault();
                                                setDeleteTarget(row.id);
                                            }
                                        }}
                                        className={`flex items-center px-3 py-[7px] border-b border-border-subtle cursor-pointer select-none transition-all duration-150 ${
                                            row.transferredBack
                                                ? 'bg-chart-6-dark/40 hover:bg-chart-6-deep/30'
                                                : 'bg-card-alt/30 hover:bg-brand-secondary-dark/40'
                                        } ${isUpdating ? 'pointer-events-none opacity-60' : ''}`}
                                    >
                                        <div className={`w-20 text-xs font-mono ${row.transferredBack ? 'text-chart-6-text' : 'text-muted-foreground'}`}>
                                            {fmtDate(row.exDate)}
                                        </div>
                                        <div className={`flex-1 text-sm font-medium truncate pr-2 ${row.transferredBack ? 'text-chart-6-200' : 'text-foreground'}`}>
                                            {row.symbol ?? row.isin}
                                            {row.symbol && (
                                                <span className="ml-1.5 text-[10px] text-disabled font-normal">
                                                    {row.isin}
                                                </span>
                                            )}
                                        </div>
                                        <div className="w-16 text-[10px] text-disabled">
                                            {row.fiscalYear.replace('_', '-')}
                                            {row.quarter ? ` ${row.quarter}` : ''}
                                        </div>
                                        <div className={`w-20 text-xs text-right font-semibold tabular-nums ${row.transferredBack ? 'text-chart-6-light' : 'text-subtle'}`}>
                                            {formatCurrency(row.amount, 0, 0)}
                                        </div>
                                        <div className="w-12 flex justify-center items-center">
                                            {row.transferredBack ? (
                                                <span className="text-[9px] text-chart-6 font-semibold tracking-wide">✓</span>
                                            ) : (
                                                <span className="text-[9px] text-line">○</span>
                                            )}
                                        </div>
                                    </div>

                                    {isWatermarkEdge && !isLast && (
                                        <div className="relative flex items-center py-0.5 px-3 select-none pointer-events-none">
                                            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-chart-6/70 to-transparent" />
                                            <span className="mx-3 flex items-center gap-1.5 text-[10px] font-semibold text-chart-6 whitespace-nowrap">
                                                <span>↑ transferred to broker</span>
                                                <span className="text-disabled">·</span>
                                                <span className="text-dim">pending ↓</span>
                                            </span>
                                            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-chart-6/70 to-transparent" />
                                        </div>
                                    )}

                                    {watermarkIdx === -1 && idx === 0 && (
                                        <div className="flex items-center justify-center py-1 px-3 select-none pointer-events-none">
                                            <span className="text-[10px] text-disabled italic">
                                                click any row to set the transfer watermark
                                            </span>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>

                {sorted.length > 0 && (
                    <div className="flex items-center justify-between px-4 py-2.5 bg-card-alt border-t border-border">
                        <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-chart-6 inline-block" />
                            <span className="text-xs text-chart-6-light font-semibold">
                                {formatCurrency(transferred, 0, 0)}
                            </span>
                            <span className="text-xs text-dim">transferred</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs text-dim">pending</span>
                            <span className="text-xs text-notice-light font-semibold">
                                {formatCurrency(pending, 0, 0)}
                            </span>
                            <span className="w-2 h-2 rounded-full bg-notice inline-block" />
                        </div>
                    </div>
                )}
            </AlphaModal>

            <AlphaAlertDialog
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                title="Delete Dividend Entry?"
                description="Are you sure you want to delete this dividend entry?"
                confirmLabel="Delete"
                status="danger"
            />
        </>
    );
}
