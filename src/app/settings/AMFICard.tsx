'use client';

import CountBadge from '@/components/ui/CountBadge';
import { useState, useEffect } from 'react';
import { Button, ListBox, Select, Spinner } from '@heroui/react';
import { ChartPie, CloudUpload, Eye, Trash2 } from 'lucide-react';
import { AlphaAlertDialog, AlphaModal } from '@/components/ui/AlphaModal';
import { notify } from '@/components/ui/toast';
import { InteractiveCard } from '@/components/ui/MotionPrimitives';
import { uploadAMFIAction, getAMFIHistory, checkAMFIStatus, deleteAMFIPeriod } from '@/app/actions/amfi';
import { initializeJob, triggerRecalculatePortfolio } from '@/app/actions';
import { useLiveData } from '@/context/LiveDataContext';

export default function AMFICard() {
    const { privacyMode } = useLiveData();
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
    const [amfiStatus, setAmfiStatus] = useState<{ needsUpdate: boolean; message: string; appliedPeriod: string } | null>(null);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [recalcJobId, setRecalcJobId] = useState<string | null>(null);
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
        let active = true;
        Promise.all([getAMFIHistory(), checkAMFIStatus()])
            .then(([history, status]) => {
                if (!active) return;
                setFailed(false);
                setAmfiHistory(history);
                setAmfiStatus(status);
            })
            .catch((error) => {
                if (!active) return;
                setFailed(true);
                console.error('Failed to fetch AMFI data:', error);
            });
        return () => {
            active = false;
        };
    }, []);

    const handleUploadAMFI = async () => {
        if (!amfiFile) return;
        setIsUploadingAMFI(true);
        const toastId = notify.info('Parsing and syncing AMFI data...', { isLoading: true, timeout: 0 });

        try {
            const formData = new FormData();
            formData.append('file', amfiFile);
            formData.append('year', amfiYear.toString());
            formData.append('halfYear', amfiHalf);

            const result = await uploadAMFIAction(formData);
            if (result.success) {
                setAmfiFile(null);
                const [newHistory, newStatus] = await Promise.all([
                    getAMFIHistory(),
                    checkAMFIStatus(),
                ]);
                setAmfiHistory(newHistory);
                setAmfiStatus(newStatus);

                notify.update(toastId, 'AMFI data synced! Starting portfolio recompute...', 'info', {
                    isLoading: true,
                    timeout: 0,
                });
                try {
                    const id = await initializeJob('RECALCULATE');
                    setRecalcJobId(id);
                    await triggerRecalculatePortfolio(id);
                    notify.update(toastId, 'AMFI data synced and snapshots recomputed!', 'success', {
                        isLoading: false,
                    });
                } catch (recomputeErr) {
                    console.error('Auto-recompute failed:', recomputeErr);
                    notify.update(toastId, 'AMFI synced but recompute failed. Please run manually.', 'error', {
                        isLoading: false,
                    });
                } finally {
                    setRecalcJobId(null);
                }
            } else {
                notify.update(toastId, 'Error: ' + result.error, 'error', { isLoading: false });
            }
        } catch (e) {
            notify.update(toastId, 'Error: ' + (e as Error).message, 'error', { isLoading: false });
        } finally {
            setIsUploadingAMFI(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setIsDeleting(true);
        try {
            const result = await deleteAMFIPeriod(deleteTarget);
            if (result.success) {
                notify.success(result.message || 'Deleted');
                const [newHistory, newStatus] = await Promise.all([getAMFIHistory(), checkAMFIStatus()]);
                setAmfiHistory(newHistory);
                setAmfiStatus(newStatus);
            } else {
                notify.error(result.error || 'Failed');
            }
        } finally {
            setIsDeleting(false);
            setDeleteTarget(null);
        }
    };

    const currentYear = useState(() => new Date().getFullYear())[0];
    const years = Array.from({ length: currentYear - 2023 + 2 }, (_, idx) => 2023 + idx);

    return (
        <>
            {failed && (
                <button className="text-warning-light text-xs mb-1" onClick={fetchAMFIData}>
                    History unavailable. Retry
                </button>
            )}
            <InteractiveCard className="glass-card panel-body h-full">
                <div className="flex flex-col gap-2 md:gap-3 h-full">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="panel-title flex items-center gap-2">
                            <span className="p-1.5 bg-brand-secondary/10 rounded-lg text-brand-secondary-text">
                                <ChartPie className="size-3.5" aria-hidden />
                            </span>
                            AMFI Classification
                        </h2>
                        <div className="flex items-center gap-2">
                            {amfiStatus && !amfiStatus.needsUpdate && (
                                <span className="text-xs text-positive-text">✓ Up to date</span>
                            )}
                            <Button
                                variant="ghost"
                                size="sm"
                                onPress={() => setHistoryModalOpen(true)}
                                isDisabled={amfiHistory.length === 0}
                                className="text-axis text-xs h-7 min-h-7 px-2"
                            >
                                <Eye className="size-3.5" aria-hidden />
                                History <CountBadge>{amfiHistory.length}</CountBadge>
                            </Button>
                        </div>
                    </div>

                    <p className="text-xs text-dim">
                        Upload AMFI market cap classification data.
                    </p>

                    {!privacyMode && (
                        <div className="flex flex-wrap items-center gap-2 bg-card-alt/40 p-2 rounded-xl border border-border-subtle">
                            <Select
                                aria-label="Year"
                                selectedKey={String(amfiYear)}
                                onSelectionChange={(key) => {
                                    if (key != null) setAmfiYear(Number(key));
                                }}
                                className="w-[84px]"
                            >
                                <Select.Trigger className="h-8 min-h-8 text-xs bg-glass-fill border border-border px-2">
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover className="alpha-popover">
                                    <ListBox>
                                        {years.map((y) => (
                                            <ListBox.Item key={y} id={String(y)} textValue={String(y)} className="text-xs">
                                                {y}
                                            </ListBox.Item>
                                        ))}
                                    </ListBox>
                                </Select.Popover>
                            </Select>

                            <Select
                                aria-label="Half"
                                selectedKey={amfiHalf}
                                onSelectionChange={(key) => {
                                    if (key === 'H1' || key === 'H2') setAmfiHalf(key);
                                }}
                                className="w-[70px]"
                            >
                                <Select.Trigger className="h-8 min-h-8 text-xs bg-glass-fill border border-border px-2">
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover className="alpha-popover">
                                    <ListBox>
                                        <ListBox.Item id="H1" textValue="H1" className="text-xs">H1</ListBox.Item>
                                        <ListBox.Item id="H2" textValue="H2" className="text-xs">H2</ListBox.Item>
                                    </ListBox>
                                </Select.Popover>
                            </Select>

                            <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
                                <input
                                    accept=".xlsx, .xls"
                                    className="hidden"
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
                                                } else if (nameLower.includes('dec') || nameLower.includes('31.12') || nameLower.includes('31-12')) {
                                                    setAmfiHalf('H2');
                                                }
                                            }
                                        }
                                    }}
                                />
                                <label
                                    htmlFor="amfi-upload-file-card"
                                    className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-[var(--radius-control)] border text-xs cursor-pointer transition-colors ${
                                        amfiFile
                                            ? 'border-chart-7/40 text-chart-7-text bg-chart-7/10'
                                            : 'border-border text-axis hover:border-highlight/20 hover:bg-glass-fill'
                                    }`}
                                >
                                    <CloudUpload className="size-3.5 shrink-0" aria-hidden />
                                    <span className="truncate">{amfiFile ? amfiFile.name.slice(0, 10) + '…' : 'Select'}</span>
                                </label>
                                <Button
                                    variant="primary"
                                    size="sm"
                                    onPress={() => void handleUploadAMFI()}
                                    isDisabled={!amfiFile || isUploadingAMFI || !!recalcJobId}
                                    className="btn-gradient h-8 min-h-8 min-w-[68px] text-xs px-3"
                                >
                                    {isUploadingAMFI || recalcJobId ? (
                                        <Spinner size="sm" color="current" />
                                    ) : (
                                        'Upload'
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </InteractiveCard>

            {/* History Modal */}
            <AlphaModal
                open={historyModalOpen}
                onClose={() => setHistoryModalOpen(false)}
                size="md"
                maxWidthClass="max-w-lg"
                mobileSheet
                title={
                    <span className="flex items-center gap-2">
                        <ChartPie className="size-4 text-brand-secondary-text" aria-hidden />
                        AMFI Classification History
                    </span>
                }
                bodyClassName="p-0"
                footer={
                    <Button variant="ghost" size="sm" onPress={() => setHistoryModalOpen(false)}>
                        Close
                    </Button>
                }
            >
                <div className="flex items-center px-2 py-1.5 md:px-3 md:py-2 bg-muted border-b border-border sticky top-0 z-10">
                    <div className="flex-1 text-xs font-semibold text-muted-foreground">Period</div>
                    <div className="w-20 text-xs font-semibold text-muted-foreground text-center">Stocks</div>
                    <div className="w-24 text-xs font-semibold text-muted-foreground text-right">Updated</div>
                    {!privacyMode && <div className="w-10" />}
                </div>

                <div className="max-h-[400px] overflow-y-auto scroll-fade-y scroll-fade-[16px]">
                    {amfiHistory.length > 0 ? (
                        amfiHistory.map((h, index) => (
                            <div
                                key={h.period}
                                className={`flex items-center px-2 py-1 max-md:min-h-11 max-md:wrap-anywhere md:px-3 md:py-2 border-b border-border-subtle ${
                                    index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'
                                }`}
                            >
                                <div className="flex-1 text-sm text-foreground font-medium">
                                    {h.period.replace('_', ' ')}
                                </div>
                                <div className="w-20 text-xs text-muted-foreground text-center tabular-nums">
                                    {h.count}
                                </div>
                                <div className="w-24 text-xs text-dim text-right tabular-nums">
                                    {new Date(h.updatedAt).toLocaleDateString()}
                                </div>
                                {!privacyMode && (
                                    <Button
                                        isIconOnly
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Delete ${h.period}`}
                                        onPress={() => setDeleteTarget(h.period)}
                                        className="text-dim hover:text-destructive ml-1 min-h-8 min-w-8"
                                    >
                                        <Trash2 className="size-4" aria-hidden />
                                    </Button>
                                )}
                            </div>
                        ))
                    ) : (
                        <div className="text-center py-8 text-dim text-sm">No AMFI history found.</div>
                    )}
                </div>
            </AlphaModal>

            <AlphaAlertDialog
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleConfirmDelete}
                title="Delete AMFI Period?"
                description={
                    <>
                        Delete classification data for{' '}
                        <strong className="text-foreground">{deleteTarget?.replace('_', ' ')}</strong>?
                    </>
                }
                confirmLabel="Delete"
                status="danger"
                isPending={isDeleting}
            />
        </>
    );
}
