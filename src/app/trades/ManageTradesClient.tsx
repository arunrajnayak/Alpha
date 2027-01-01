'use client';

import { PageAction } from '@/components/ui/PageAction';
import { CalendarDays, ChevronDown, CircleCheck, ClipboardCheck, File, List, Pencil, Plus, RefreshCw, Search, Trash2, TriangleAlert, Upload, X } from 'lucide-react';
import { tradeHeader, tradeTableClass, TradesPending } from './TradeHeader';
import { Alert, Button, InputGroup, Spinner, TextField, Tooltip } from '@heroui/react';
import { AnimatePresence, motion } from 'motion/react';
import { AlphaAlertDialog, AlphaModal } from '@/components/ui/AlphaModal';
import { notify } from '@/components/ui/toast';

import { todayISTYmd } from '@/lib/tz';
import { useTransactions, invalidatePortfolioData } from '@/hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';

import EmptyState from '@/components/ui/EmptyState';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import React, { useState, useMemo, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import TradeDialog from '@/components/trades/TradeDialog';
import { TableVirtuoso } from 'react-virtuoso';
import { rebuildAfterTrade, addTransaction, updateTransaction, deleteTransaction, validateSymbols, type SymbolValidationResult, processZerodhaUpload, getCurrentStockQuantities } from '../actions';
import { syncZerodhaOrdersNow } from '@/app/actions/auth';
import { useImport } from '@/context/ImportContext';
import { useLiveData } from '@/context/LiveDataContext';
import { validateTradebook, type ParsedTrade, type Discrepancy, type TradeSummary, detectDiscrepancies, generateSummary } from '@/lib/tradeValidation';
import { formatCurrency, formatNumber } from '@/lib/format';
import UploadPreviewModal from '@/components/trades/UploadPreviewModal';
import { Transaction } from '@prisma/client';


type UploadStatus = 'idle' | 'validating' | 'preview' | 'uploading' | 'processing' | 'success' | 'error';

// Grouped Transaction Interface
interface GroupedTransaction {
    id: string; // Composite ID
    date: Date;
    symbol: string;
    type: string;
    quantity: number;
    avgPrice: number;
    totalAmount: number;
    transactions: Transaction[];
    isExpanded?: boolean;
}

interface DailyGroup {
    dateStr: string;
    date: Date;
    transactions: Transaction[];
    netCashflow: number;
    count: number;
}

// Virtuoso Components
const VirtuosoScroller = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => (
    <div {...props} ref={ref} className={`overscroll-contain overflow-auto ${props.className ?? ''}`} />
));
VirtuosoScroller.displayName = 'VirtuosoScroller';

const VirtuosoTable = (props: React.TableHTMLAttributes<HTMLTableElement>) => (
    <table
        {...props}
        className={`alpha-table border-separate border-spacing-0 ${tradeTableClass} [&_:is(th,td):not([colspan])]:px-2.5 [&_:is(th,td):not([colspan])]:py-2 [&_:is(th,td):not([colspan])]:whitespace-nowrap [&_:is(th,td):not([colspan]):first-child]:px-0 [&_:is(th,td):not([colspan]):first-child]:text-center [&_:is(th,td):not([colspan]):last-child]:pr-4 ${props.className ?? ''}`}
    />
);

const VirtuosoTableHead = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>((props, ref) => (
    <thead {...props} ref={ref} className="z-50 bg-card sticky top-0" />
));
VirtuosoTableHead.displayName = 'VirtuosoTableHead';

const VirtuosoTableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>((props, ref) => (
    <tbody {...props} ref={ref} />
));
VirtuosoTableBody.displayName = 'VirtuosoTableBody';

const VirtuosoTableRow = (props: React.HTMLAttributes<HTMLTableRowElement>) => (
    <tr {...props} className={`hover:bg-highlight/[0.02] transition-colors ${props.className ?? ''}`} />
);

// Types for flattened list
type FlatItem = 
    | { type: 'group'; data: GroupedTransaction }
    | { type: 'group-detail'; parent: GroupedTransaction }
    | { type: 'daily'; data: DailyGroup }
    | { type: 'daily-detail'; parent: DailyGroup };

export default function ManageTradesClient({ 
    initialMappings = {} 
}: { 
    initialMappings?: Record<string, string>
}) {
    const queryClient = useQueryClient();
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingTrade, setEditingTrade] = useState<Transaction | null>(null);
    const [filterValue, setFilterValue] = useState("");
    const [search, setSearch] = useState('');
    React.useEffect(() => {
        const timer = setTimeout(() => setSearch(filterValue), 180);
        return () => clearTimeout(timer);
    }, [filterValue]);
    const trades = useTransactions(search);
    const pages = trades.data?.pages;
    const searching = search !== filterValue || trades.isPlaceholderData;
    const [viewMode, setViewMode] = useState<'default' | 'daily'>('default');
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
    const [expandedDailyGroups, setExpandedDailyGroups] = useState<Set<string>>(new Set());
    const [deleteConfirmation, setDeleteConfirmation] = useState<{ open: boolean; id: number | null }>({
        open: false,
        id: null
    });

    // Upload State
    const [file, setFile] = useState<File | null>(null);
    const [dragging, setDragging] = useState(false);
    const [uploadStatus, setUploadStatus] = useState<UploadStatus>('idle');
    const [uploadMessage, setUploadMessage] = useState<string>('');
    const [uploadProgress, setUploadProgress] = useState<number>(0);
    const fileInputRef = useRef<HTMLInputElement>(null);
    
    // Validation state
    const [validatedTrades, setValidatedTrades] = useState<ParsedTrade[]>([]);
    const [discrepancies, setDiscrepancies] = useState<Discrepancy[]>([]);
    const [summary, setSummary] = useState<TradeSummary>({ 
        totalBuys: 0, 
        totalSells: 0, 
        totalExits: 0,
        uniqueSymbols: [], 
        dateRange: null, 
        totalValue: 0 
    });
    const [symbolValidation, setSymbolValidation] = useState<SymbolValidationResult[]>([]);
    const [isPreviewOpen, setIsPreviewOpen] = useState(false);
    const { isImporting: isGlobalImporting } = useImport();
    const [showUploadSection, setShowUploadSection] = useState(false);
    // Existing holdings for discrepancy validation
    const [existingHoldings, setExistingHoldings] = useState<Record<string, number>>({});
    // Sync Orders state
    const [isSyncing, setIsSyncing] = useState(false);
    // Initialize preview state with known mappings
    
    const hasSearchFilter = Boolean(filterValue);
    const { privacyMode } = useLiveData();
    
    // Grouping Logic
    const groupedTransactions = useMemo(() => {
        if (!pages || viewMode !== 'default') return [];
        const groups = new Map<string, GroupedTransaction>();

        for (const page of pages) for (const t of page.rows) {
            // Key: Date + Symbol + Type
            const dateStr = todayISTYmd(t.date);
            const key = `${dateStr}-${t.symbol}-${t.type}`;

            if (!groups.has(key)) {
                groups.set(key, {
                    id: key,
                    date: new Date(t.date),
                    symbol: t.symbol,
                    type: t.type,
                    quantity: 0,
                    avgPrice: 0,
                    totalAmount: 0,
                    transactions: []
                });
            }

            const group = groups.get(key)!;
            group.transactions.push(t);
            group.quantity += t.quantity;
            group.totalAmount += (t.quantity * t.price);
        }

        // Finalize averages
        const result: GroupedTransaction[] = [];
        for (const g of groups.values()) {
            g.avgPrice = g.quantity > 0 ? g.totalAmount / g.quantity : 0;
            // Sort internal transactions by ID or creation?
            g.transactions.sort((a, b) => b.id - a.id);
            result.push(g);
        }

        // Sort groups by date descending
        // Sort groups by date descending
        return result.sort((a, b) => b.date.getTime() - a.date.getTime());
    }, [pages, viewMode]);

    // Daily Grouping Logic
    const dailyGroups = useMemo(() => {
        if (!pages || viewMode !== 'daily') return [];
        const groups = new Map<string, DailyGroup>();

        for (const page of pages) for (const t of page.rows) {
            const dateStr = todayISTYmd(t.date);
            
            if (!groups.has(dateStr)) {
                groups.set(dateStr, {
                    dateStr,
                    date: new Date(t.date),
                    transactions: [],
                    netCashflow: 0,
                    count: 0
                });
            }

            const group = groups.get(dateStr)!;
            group.transactions.push(t);
            group.count += 1;
            
            // Cashflow: Buy is outflow (-), Sell is inflow (+)
            const amount = t.quantity * t.price;
            if (t.type === 'BUY') {
                group.netCashflow -= amount;
            } else {
                group.netCashflow += amount;
            }
        }

        const result = Array.from(groups.values());
        // Sort by date descending
        return result.sort((a, b) => b.date.getTime() - a.date.getTime());
    }, [pages, viewMode]);

    // Flatten the data for proper virtualization of expanded rows
    const flattenedItems = useMemo(() => {
        const result: FlatItem[] = [];

        if (viewMode === 'default') {
            groupedTransactions.forEach(group => {
                result.push({ type: 'group', data: group });
                if (expandedGroups.has(group.id)) {
                    result.push({ type: 'group-detail', parent: group });
                }
            });
        } else {
            dailyGroups.forEach(group => {
                result.push({ type: 'daily', data: group });
                if (expandedDailyGroups.has(group.dateStr)) {
                    result.push({ type: 'daily-detail', parent: group });
                }
            });
        }
        return result;
    }, [viewMode, groupedTransactions, dailyGroups, expandedGroups, expandedDailyGroups]);

    const handleAdd = useCallback(() => {
        setEditingTrade(null);
        setIsDialogOpen(true);
    }, []);

    const handleEdit = useCallback((trade: Transaction) => {
        setEditingTrade(trade);
        setIsDialogOpen(true);
    }, []);

    const handleDelete = useCallback((id: number) => {
        setDeleteConfirmation({ open: true, id });
    }, []);

    const pending = useRef(false);
    const [saving, setSaving] = useState(false);
    const [needsRebuild, setNeedsRebuild] = useState(false);
    const [uncertain, setUncertain] = useState(false);
    const validationVersion = useRef(0);
    const [previewVersion, setPreviewVersion] = useState(0);

    const mutate = useCallback(async (
        write: () => Promise<{ status: 'saved' | 'rejected' | 'recalculate' }>,
        message: string,
    ) => {
        if (pending.current || uncertain) return false;
        pending.current = true;
        setSaving(true);
        try {
            const result = await write();
            if (result.status === 'rejected') {
                notify.error('Save failed. Check the details and retry.');
                return false;
            }
            if (result.status === 'recalculate') setNeedsRebuild(true);
            else notify.success(message);
            void invalidatePortfolioData(queryClient);
            return true;
        } catch {
            // A lost response is not evidence of a rollback. Do not replay it.
            setUncertain(true);
            void invalidatePortfolioData(queryClient);
            return false;
        } finally {
            pending.current = false;
            setSaving(false);
        }
    }, [queryClient, uncertain]);

    const confirmDelete = async () => {
        const { id } = deleteConfirmation;
        if (id && await mutate(() => deleteTransaction(id), 'Trade deleted successfully')) {
            setDeleteConfirmation({ open: false, id: null });
        }
    };

    const cancelDelete = useCallback(() => {
        setDeleteConfirmation({ open: false, id: null });
    }, []);

     
    const handleSubmit = async (data: Parameters<typeof addTransaction>[0]) => {
        const saved = await mutate(
            () => editingTrade ? updateTransaction(editingTrade.id, data) : addTransaction(data),
            editingTrade ? 'Trade updated successfully' : 'Trade added successfully',
        );
        if (saved) setIsDialogOpen(false);
    };

    
    const toggleGroup = useCallback((groupId: string) => {
        setExpandedGroups(prev => {
            const newSet = new Set(prev);
            if (newSet.has(groupId)) {
                newSet.delete(groupId);
            } else {
                newSet.add(groupId);
            }
            return newSet;
        });
    }, []);

    const toggleDailyGroup = useCallback((dateStr: string) => {
        setExpandedDailyGroups(prev => {
            const newSet = new Set(prev);
            if (newSet.has(dateStr)) {
                newSet.delete(dateStr);
            } else {
                newSet.add(dateStr);
            }
            return newSet;
        });
    }, []);

    // Upload Functions
    const validateFileType = (fileToValidate: File): { valid: boolean; error?: string } => {
        if (!fileToValidate.name.endsWith('.csv')) {
            return { valid: false, error: 'Please upload a CSV file' };
        }
        if (fileToValidate.size > 10 * 1024 * 1024) {
            return { valid: false, error: 'File size must be less than 10MB' };
        }
        return { valid: true };
    };

    const handleValidateAndPreview = async (fileOrEvent: React.FormEvent | File) => {
        const version = ++validationVersion.current;
        let currentFile = file;

        if (fileOrEvent instanceof File) {
            currentFile = fileOrEvent as File;
        } else if ('preventDefault' in fileOrEvent) {
            fileOrEvent.preventDefault();
        }
        
        if (!currentFile) {
            setUploadStatus('idle');
            return;
        }

        setUploadStatus('validating');
        setUploadMessage('Parsing and validating trades...');
        setUploadProgress(20);

        try {
            const csvContent = await currentFile.text();
            if (version !== validationVersion.current) return;
            setUploadProgress(50);
            
            const result = validateTradebook(csvContent);
            
            setUploadProgress(80);

            if (!result.success) {
                setUploadStatus('error');
                setUploadMessage(result.error || 'Failed to parse CSV file');
                setUploadProgress(0);
                return;
            }

            // Apply existing symbol mappings
            const mappedTrades = result.trades.map(t => {
                const mappedSymbol = initialMappings[t.symbol];
                if (mappedSymbol) {
                    return { ...t, symbol: mappedSymbol };
                }
                return t;
            });

            setUploadMessage('Verifying symbols with live market data...');
            let validationResults: SymbolValidationResult[] = [];
            let autoResolvedTrades = [...mappedTrades];

            try {
                // Get unique symbols with ISIN from MAPPED trades
                const uniqueInputsMap = new Map<string, { symbol: string, isin?: string }>();
                mappedTrades.forEach(t => {
                     // Collect ISIN data
                     if (!uniqueInputsMap.has(t.symbol) || (t.isin && !uniqueInputsMap.get(t.symbol)?.isin)) {
                         uniqueInputsMap.set(t.symbol, { symbol: t.symbol, isin: t.isin });
                     }
                });
                
                // Call validation with objects including ISIN
                validationResults = await validateSymbols(Array.from(uniqueInputsMap.values()));
                
                if (version !== validationVersion.current) return;
                // Apply Auto-Resolutions
                const autoResolutions = new Map<string, string>();
                validationResults.forEach(res => {
                    if (res.resolvedSymbol && res.originalSymbol) {
                        autoResolutions.set(res.originalSymbol, res.resolvedSymbol);
                    }
                });

                if (autoResolutions.size > 0) {
                    autoResolvedTrades = mappedTrades.map(t => {
                        const newSym = autoResolutions.get(t.symbol);
                        return newSym ? { ...t, symbol: newSym } : t;
                    });
                }

            } catch (err) {
                console.error("Symbol validation failed (non-blocking):", err);
            }

            // Fetch existing stock quantities to use as starting balance for discrepancy detection
            if (version !== validationVersion.current) return;
            setUploadMessage('Checking against existing holdings...');
            let fetchedHoldings: Record<string, number> = {};
            try {
                fetchedHoldings = await getCurrentStockQuantities();
            } catch (err) {
                console.error("Failed to fetch existing holdings (non-blocking):", err);
            }
            if (version !== validationVersion.current) return;
            setPreviewVersion(version);
            setExistingHoldings(fetchedHoldings);

            setValidatedTrades(autoResolvedTrades);
            // Re-detect discrepancies on validated (and potentially resolved) trades WITH existing holdings
            // This prevents false positives when selling shares you already own
            setDiscrepancies(detectDiscrepancies(autoResolvedTrades, fetchedHoldings));
            setSummary(generateSummary(autoResolvedTrades));
            
            setSymbolValidation(validationResults);
            
            setUploadStatus('preview');
            setIsPreviewOpen(true);
            setUploadProgress(0);
        } catch (error: unknown) {
            if (version !== validationVersion.current) return;
            console.error(error);
            const errorMessage = error instanceof Error ? error.message : 'An error occurred while processing the file';
            setUploadStatus('error');
            setUploadMessage(errorMessage);
            setUploadProgress(0);
        }
    };

    const handleFile = (selectedFile: File) => {
        handleUploadReset();
        setUploadStatus('validating');
        setUploadMessage('Validating file...');
        
        const validation = validateFileType(selectedFile);
        if (!validation.valid) {
            setUploadStatus('error');
            setUploadMessage(validation.error || 'Invalid file');
            return;
        }

        setFile(selectedFile);
        handleValidateAndPreview(selectedFile);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            handleFile(e.target.files[0]);
        }
    };


    const handleConfirmImport = async (filteredTrades?: ParsedTrade[], symbolMappings?: Record<string, string>) => {
        if (!file && !filteredTrades) return;

        const formData = new FormData();
        
        if (filteredTrades) {
            formData.append('trades_json', JSON.stringify(filteredTrades));
        } else if (file) {
            formData.append('file', file);
        }

        // Add mappings if any
        if (symbolMappings) {
            formData.append('mappings', JSON.stringify(symbolMappings));
        }

        if (await mutate(() => processZerodhaUpload(formData), 'Import complete')) {
            setShowUploadSection(false);
            handleClosePreview();
        }
    };

    const handleClosePreview = () => {
        if (pending.current) return;
        setIsPreviewOpen(false);
        handleUploadReset();
    };

    const handleUploadReset = () => {
        validationVersion.current++;
        setFile(null);
        setUploadStatus('idle');
        setUploadMessage('');
        setUploadProgress(0);
        setValidatedTrades([]);
        setDiscrepancies([]);
        setSummary({ totalBuys: 0, totalSells: 0, totalExits: 0, uniqueSymbols: [], dateRange: null, totalValue: 0 });
        setSymbolValidation([]);

        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleSyncOrders = async () => {
        if (isSyncing || isGlobalImporting) return;

        setIsSyncing(true);
        const toastId = notify.info('Syncing today’s executed Zerodha orders…', { isLoading: true, timeout: 0 });
        try {
            const result = await syncZerodhaOrdersNow();
            notify.update(toastId, result.message, result.success ? 'success' : 'error', { isLoading: false });
        } catch {
            notify.update(toastId, 'Could not confirm the sync. Check your trades before retrying.', 'error', { isLoading: false });
        } finally {
            // Another sync may have imported the orders, or recalculation may
            // have failed after the database commit. Refresh in either case.
            void invalidatePortfolioData(queryClient);
            setIsSyncing(false);
        }
    };

    const formatFileSize = (bytes: number): string => {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    };

    return (
        <div className="page-stack h-full">
            {needsRebuild && (
                <Alert status="warning" className="rounded-xl border border-warning/30 bg-warning/10 items-center">
                    <Alert.Indicator />
                    <Alert.Content className="flex-1">
                        <Alert.Description>Trades saved. Portfolio totals need recalculation.</Alert.Description>
                    </Alert.Content>
                    <Button size="sm" variant="outline" isDisabled={saving} onPress={async () => {
                        setSaving(true);
                        try {
                            await rebuildAfterTrade();
                            void invalidatePortfolioData(queryClient);
                            setNeedsRebuild(false);
                        } catch {
                            notify.error('Recalculation failed. Retry when connected.');
                        } finally { setSaving(false); }
                    }}>
                        Retry calculation
                    </Button>
                </Alert>
            )}
            <AlphaModal
                open={uncertain}
                onClose={() => {
                    setUncertain(false);
                    setIsDialogOpen(false);
                    cancelDelete();
                    handleClosePreview();
                    void trades.refetch();
                }}
                size="sm"
                title="Check saved trades"
                footer={
                    <Button variant="primary" onPress={() => {
                        setUncertain(false);
                        setIsDialogOpen(false);
                        cancelDelete();
                        handleClosePreview();
                        void trades.refetch();
                    }}>
                        Review transactions
                    </Button>
                }
            >
                <p className="text-sm text-muted-foreground">
                    The server response was lost. Review the refreshed transactions before submitting again.
                </p>
            </AlphaModal>
            {/* Header and Actions Row */}
            <div className="page-toolbar shrink-0 max-sm:flex-col max-sm:items-stretch!">
                <h1 className="page-title shrink-0">
                    <span className="gradient-text">Trades</span>
                </h1>

                <div className="flex min-w-0 flex-1 items-center max-sm:flex-wrap max-sm:justify-between sm:justify-end gap-1 md:gap-2.5">
                    <TextField
                        aria-label="Search by symbol"
                        className="min-w-0 flex-[0_1_300px] max-sm:basis-full"
                    >
                        <InputGroup fullWidth className="bg-glass-fill border border-border rounded-[var(--radius-control)] h-[var(--control-height)]">
                            <InputGroup.Prefix className="pl-3 text-muted-foreground">
                                <Search className="size-4" aria-hidden />
                            </InputGroup.Prefix>
                            <InputGroup.Input
                                placeholder="Search by symbol"
                                value={filterValue}
                                onChange={(e) => setFilterValue(e.target.value)}
                                className="text-sm text-highlight"
                            />
                            {filterValue && (
                                <InputGroup.Suffix className="pr-1">
                                    <Button
                                        isIconOnly
                                        size="sm"
                                        variant="ghost"
                                        aria-label="Clear search"
                                        onPress={() => setFilterValue('')}
                                        className="min-h-7 min-w-7 text-muted-foreground"
                                    >
                                        <X className="size-3.5" aria-hidden />
                                    </Button>
                                </InputGroup.Suffix>
                            )}
                        </InputGroup>
                    </TextField>

                    <SegmentedControl
                        value={viewMode}
                        exclusive
                        onChange={(_e, newMode) => {
                            if (newMode) setViewMode(newMode);
                        }}
                        aria-label="view mode"
                        className="shrink-0"
                    >
                        <SegmentedOption value="default" aria-label="Trade list">
                            <List className="size-4" aria-hidden />
                            <span className="hidden md:inline">Trade list</span>
                        </SegmentedOption>
                        <SegmentedOption value="daily" aria-label="Daily summary">
                            <CalendarDays className="size-4" aria-hidden />
                            <span className="hidden md:inline">Daily summary</span>
                        </SegmentedOption>
                    </SegmentedControl>

                    {!privacyMode && (
                      <>
                        <PageAction icon={Plus} label="Add trade" onClick={handleAdd} />
                        <PageAction icon={Upload} label="Upload CSV" aria-expanded={showUploadSection}
                            onClick={() => setShowUploadSection(!showUploadSection)} />
                        <PageAction icon={RefreshCw} label="Sync orders from Zerodha" tone="positive"
                            onClick={handleSyncOrders} busy={isSyncing} disabled={isGlobalImporting} />
                      </>
                    )}
                </div>
            </div>
            <AnimatePresence initial={false}>
            {showUploadSection && !privacyMode && (
            <motion.div
                key="upload-section"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="shrink-0 max-h-[55%] overflow-y-auto"
            >
                <div className="glass-card p-2 sm:p-4 space-y-2 sm:space-y-4">
                    <form onSubmit={handleValidateAndPreview} className="space-y-3">
                        {/* File Selection Zone */}
                        <div
                            onClick={() => fileInputRef.current?.click()}
                            onDragOver={event => {
                                event.preventDefault();
                                if (event.dataTransfer.types.includes('Files')) setDragging(true);
                            }}
                            onDragLeave={event => {
                                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
                            }}
                            onDrop={event => {
                                event.preventDefault();
                                setDragging(false);
                                if (['validating', 'uploading', 'processing'].includes(uploadStatus)) return;
                                const dropped = event.dataTransfer.files[0];
                                if (dropped) handleFile(dropped);
                            }}
                            className={`
                                relative p-4 rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer ${dragging ? 'ring-2 ring-primary bg-primary/10' : ''}
                                ${uploadStatus === 'error' 
                                    ? 'border-destructive/50 bg-destructive/5'
                                    : uploadStatus === 'success'
                                    ? 'border-success/50 bg-success/5'
                                    : 'border-highlight/20 hover:border-primary/50 hover:bg-glass-fill'
                                }
                            `}
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".csv"
                                onChange={handleFileChange}
                                className="hidden"
                            />
                            
                            {!file ? (
                                <div className="flex flex-col items-center gap-2 text-center">
                                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-primary/20 to-brand-secondary/20 flex items-center justify-center border border-border">
                                        <File className="size-[18px] text-primary-text" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-medium text-foreground">Choose CSV</h3>
                                        <p className="text-[10px] text-muted-foreground mt-0.5">
                                            Zerodha tradebook
                                        </p>
                                    </div>
                                    <div className="flex gap-2 text-[10px] text-dim">
                                        <span className="px-1.5 py-0.5 rounded-md bg-glass-fill border border-border">.CSV only</span>
                                        <span className="px-1.5 py-0.5 rounded-md bg-glass-fill border border-border">Max 10MB</span>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-success/20 to-chart-6/20 flex items-center justify-center border border-success/30 flex-shrink-0">
                                        <CircleCheck className="size-[18px] text-gain" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-medium text-sm text-foreground truncate">{file.name}</p>
                                        <p className="text-xs text-muted-foreground">{formatFileSize(file.size)} • CSV Document</p>
                                    </div>
                                    {uploadStatus === 'idle' && (
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); handleUploadReset(); }}
                                            className="p-1.5 rounded-lg hover:bg-destructive/20 text-muted-foreground hover:text-loss transition-all"
                                        >
                                            <span className="text-base">✕</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Progress Bar */}
                        {(uploadStatus === 'validating' || uploadStatus === 'uploading' || uploadStatus === 'processing') && (
                            <div className="space-y-1 alpha-enter">
                                <div className="flex justify-between text-xs">
                                    <span className="text-muted-foreground">{uploadMessage}</span>
                                    <span className="text-primary-text">{uploadProgress}%</span>
                                </div>
                                <div className="h-1.5 w-full bg-highlight/10 rounded-full overflow-hidden">
                                    <div 
                                        className="h-full bg-gradient-to-r from-primary via-brand-secondary to-brand-highlight transition-all duration-300"
                                        style={{ width: `${uploadProgress}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Status Messages */}
                        {uploadStatus === 'success' && (
                            <div className="p-3 rounded-lg bg-gradient-to-r from-success/10 to-chart-6/10 border border-success/30 alpha-enter">
                                <div className="flex items-center gap-2">
                                    <CircleCheck className="size-5 text-gain alpha-detail" />
                                    <div>
                                        <p className="font-semibold text-sm text-gain">{uploadMessage}</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {uploadStatus === 'error' && (
                            <div className="p-3 rounded-lg bg-gradient-to-r from-destructive/10 to-caution/10 border border-destructive/30 alpha-enter">
                                <div className="flex items-center gap-2">
                                    <TriangleAlert className="size-5 text-loss" />
                                    <div>
                                        <p className="font-semibold text-sm text-loss">Upload Failed</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">{uploadMessage}</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Action Button */}
                        {uploadStatus !== 'success' && (
                            <Button
                                type="button"
                                onPress={() => {
                                    if (file && !['validating', 'uploading', 'processing'].includes(uploadStatus)) {
                                        handleValidateAndPreview({ preventDefault: () => {} } as React.FormEvent);
                                    }
                                }}
                                isDisabled={!file || ['validating', 'uploading', 'processing'].includes(uploadStatus)}
                                className="w-full btn-gradient font-semibold shadow-lg hover:shadow-primary/25 py-3 text-sm"
                                variant="primary"
                            >
                                {['validating', 'uploading', 'processing'].includes(uploadStatus) ? (
                                    <div className="flex items-center gap-2">
                                        <Spinner size="sm" color="current" />
                                        <span>
                                            {uploadStatus === 'validating' ? 'Validating...' : 'Processing...'}
                                        </span>
                                    </div>
                                ) : (
                                    <span className="flex items-center gap-2">
                                        <ClipboardCheck className="size-4" />
                                        Validate & Preview
                                    </span>
                                )}
                            </Button>
                        )}

                        {uploadStatus === 'success' && (
                            <Button
                                onPress={handleUploadReset}
                                variant="outline"
                                className="w-full text-muted-foreground hover:text-foreground border-highlight/20 hover:border-highlight/40 py-3 text-sm"
                            >
                                Upload Another
                            </Button>
                        )}
                    </form>

                    <div className="flex justify-end">
                        <a 
                            href="https://console.zerodha.com/reports/tradebook" 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-md bg-primary/10 text-primary-text hover:bg-primary/20 hover:text-primary-light text-[10px] font-medium transition-all border border-primary/20 hover:border-primary/40"
                        >
                            Download tradebook from Zerodha
                        </a>
                    </div>
                </div>
            </motion.div>
            )}
            </AnimatePresence>
            {trades.isError && <button onClick={() => trades.isFetchNextPageError ? trades.fetchNextPage() : trades.refetch()}>Could not load trades. Retry</button>}
            {searching && <span role="status" className="text-xs text-muted-foreground">Searching trades…</span>}
            {trades.isPending ? <TradesPending viewMode={viewMode} /> :
             flattenedItems.length > 0 ? (
                 <RevealCard immediate className="glass-card flex-1 min-h-0 min-w-0 overflow-hidden" aria-busy={searching} inert={searching}>
                    <TableVirtuoso
                        data={flattenedItems}
                        endReached={() => {
                            if (!searching && trades.hasNextPage && !trades.isFetching) void trades.fetchNextPage();
                        }}
                        components={{
                            Scroller: VirtuosoScroller,
                            Table: VirtuosoTable,
                            TableHead: VirtuosoTableHead,
                            TableBody: VirtuosoTableBody,
                            TableRow: VirtuosoTableRow,
                        }}
                        fixedHeaderContent={() => tradeHeader(privacyMode, viewMode)}
                        itemContent={(_index, item: FlatItem) => {
                            if (item.type === 'group') {
                                const group = item.data;
                                const isExpanded = expandedGroups.has(group.id);
                                const hasMultiple = group.transactions.length > 1;

                                return (
                                    <>
                                        <td className="border-b-0">
                                            {hasMultiple && (
                                                <Button
                                                    isIconOnly
                                                    size="sm"
                                                    variant="ghost"
                                                    aria-label="expand row"
                                                    onPress={() => toggleGroup(group.id)}
                                                    className="min-h-7 min-w-7 text-axis"
                                                >
                                                    <ChevronDown
                                                        className={`size-4 transition-transform duration-180 ${isExpanded ? 'rotate-180' : ''}`}
                                                        aria-hidden
                                                    />
                                                </Button>
                                            )}
                                        </td>
                                        <td className="text-subtle border-b-0">{format(group.date, 'dd MMM yyyy')}</td>
                                        <td className="border-b-0">
                                            <div className="flex items-center gap-2">
                                                <span className="font-semibold text-foreground whitespace-normal [overflow-wrap:anywhere]" title={group.symbol}>
                                                    {group.symbol}
                                                </span>
                                            </div>
                                        </td>
                                        <td align="center" className="border-b-0">
                                            <div className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${group.type === 'BUY' ? 'bg-success/10 text-gain' : 'bg-destructive/10 text-loss'}`}>
                                                {group.type}
                                            </div>
                                        </td>
                                        {!privacyMode && <td align="right" className="text-subtle border-b-0">{formatNumber(group.quantity, 0, 0)}</td>}
                                        <td align="right" className="text-subtle border-b-0">{formatCurrency(group.avgPrice, 2, 2)}</td>
                                        {!privacyMode && (
                                          <td align="right" className="text-muted-foreground border-b-0">
                                              {formatCurrency(group.totalAmount, 0, 0)}
                                          </td>
                                        )}
                                        {!privacyMode && (
                                          <td align="center" className="text-muted-foreground border-b-0">
                                              {hasMultiple ? group.transactions.length : (
                                                  <div className="flex justify-center gap-1">
                                                      <Tooltip delay={200}>
                                                          <Tooltip.Trigger>
                                                              <Button
                                                                  isIconOnly
                                                                  size="sm"
                                                                  variant="ghost"
                                                                  aria-label="Edit trade"
                                                                  onPress={() => handleEdit(group.transactions[0])}
                                                                  className="min-h-8 min-w-8 text-muted-foreground hover:text-primary-text"
                                                              >
                                                                  <Pencil className="size-4" aria-hidden />
                                                              </Button>
                                                          </Tooltip.Trigger>
                                                          <Tooltip.Content className="alpha-popover text-xs px-2 py-1">Edit trade</Tooltip.Content>
                                                      </Tooltip>
                                                      <Tooltip delay={200}>
                                                          <Tooltip.Trigger>
                                                              <Button
                                                                  isIconOnly
                                                                  size="sm"
                                                                  variant="ghost"
                                                                  aria-label="Delete trade"
                                                                  onPress={() => handleDelete(group.transactions[0].id)}
                                                                  className="min-h-8 min-w-8 text-dim hover:text-loss"
                                                              >
                                                                  <Trash2 className="size-4" aria-hidden />
                                                              </Button>
                                                          </Tooltip.Trigger>
                                                          <Tooltip.Content className="alpha-popover text-xs px-2 py-1">Delete trade</Tooltip.Content>
                                                      </Tooltip>
                                                  </div>
                                              )}
                                          </td>
                                        )}
                                    </>
                                );
                            } else if (item.type === 'group-detail') {
                                const group = item.parent;
                                return (
                                    <td className="py-0 border-b border-border-subtle" colSpan={privacyMode ? 5 : 8}>
                                        <div className="m-2 overflow-x-auto">
                                            <table className="alpha-table text-xs" aria-label="purchases">
                                                <thead>
                                                    <tr>
                                                        <th scope="col" className="text-[11px]">Time/ID</th>
                                                        {!privacyMode && <th scope="col" align="right" className="text-[11px]">Qty</th>}
                                                        <th scope="col" align="right" className="text-[11px]">Price</th>
                                                        {!privacyMode && <th scope="col" align="center" className="text-[11px]">Actions</th>}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {group.transactions.map((tx) => (
                                                        <tr key={tx.id}>
                                                            <th scope="row" className="text-muted-foreground font-normal">#{tx.id}</th>
                                                            {!privacyMode && <td align="right" className="text-muted-foreground">{formatNumber(tx.quantity, 0, 0)}</td>}
                                                            <td align="right" className="text-muted-foreground">{formatCurrency(tx.price, 2, 2)}</td>
                                                            {!privacyMode && (
                                                              <td align="center">
                                                                  <div className="flex justify-center gap-1">
                                                                      <Button isIconOnly size="sm" variant="ghost" aria-label="Edit trade" onPress={() => handleEdit(tx)} className="min-h-7 min-w-7 text-dim hover:text-primary-text">
                                                                          <Pencil className="size-3.5" aria-hidden />
                                                                      </Button>
                                                                      <Button isIconOnly size="sm" variant="ghost" aria-label="Delete trade" onPress={() => handleDelete(tx.id)} className="min-h-7 min-w-7 text-dim hover:text-loss">
                                                                          <Trash2 className="size-3.5" aria-hidden />
                                                                      </Button>
                                                                  </div>
                                                              </td>
                                                            )}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </td>
                                );
                            } else if (item.type === 'daily') {
                                const group = item.data;
                                const isExpanded = expandedDailyGroups.has(group.dateStr);

                                return (
                                    <>
                                        <td className="border-b-0">
                                            <Button
                                                isIconOnly
                                                size="sm"
                                                variant="ghost"
                                                aria-label="expand row"
                                                onPress={() => toggleDailyGroup(group.dateStr)}
                                                className="min-h-7 min-w-7 text-axis"
                                            >
                                                <ChevronDown
                                                    className={`size-4 transition-transform duration-180 ${isExpanded ? 'rotate-180' : ''}`}
                                                    aria-hidden
                                                />
                                            </Button>
                                        </td>
                                        <td className="text-subtle border-b-0">{format(group.date, 'dd MMM yyyy')}</td>
                                        <td align="center" className="text-subtle border-b-0">{group.count}</td>
                                        {!privacyMode && (
                                          <td align="right" className="border-b-0">
                                              <span className={group.netCashflow >= 0 ? 'text-gain' : 'text-loss'}>
                                                  {(group.netCashflow >= 0 ? '+' : '') + formatCurrency(Math.abs(group.netCashflow), 2, 2)}
                                              </span>
                                          </td>
                                        )}
                                    </>
                                );
                            } else if (item.type === 'daily-detail') {
                                const group = item.parent;
                                return (
                                    <td className="py-0 border-b border-border-subtle" colSpan={privacyMode ? 3 : 4}>
                                        <div className="m-3 overflow-x-auto">
                                            <table className="alpha-table text-xs">
                                                <thead>
                                                    <tr>
                                                        <th scope="col" className="text-[11px]">Symbol</th>
                                                        <th scope="col" className="text-[11px]">Type</th>
                                                        {!privacyMode && <th scope="col" align="right" className="text-[11px]">Qty</th>}
                                                        <th scope="col" align="right" className="text-[11px]">Price</th>
                                                        {!privacyMode && <th scope="col" align="right" className="text-[11px]">Amount</th>}
                                                        {!privacyMode && <th scope="col" align="center" className="text-[11px]">Actions</th>}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {group.transactions.map((tx) => (
                                                        <tr key={tx.id}>
                                                            <td className="text-highlight font-semibold">{tx.symbol}</td>
                                                            <td>
                                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tx.type === 'BUY' ? 'bg-success/10 text-gain' : 'bg-destructive/10 text-loss'}`}>
                                                                    {tx.type}
                                                                </span>
                                                            </td>
                                                            {!privacyMode && <td align="right" className="text-muted-foreground">{formatNumber(tx.quantity, 0, 0)}</td>}
                                                            <td align="right" className="text-muted-foreground">{formatCurrency(tx.price, 2, 2)}</td>
                                                            {!privacyMode && (
                                                              <td align="right" className="text-muted-foreground">
                                                                  {formatCurrency(tx.quantity * tx.price, 2, 2)}
                                                              </td>
                                                            )}
                                                            {!privacyMode && (
                                                              <td align="center">
                                                                  <div className="flex justify-center gap-1">
                                                                      <Button isIconOnly size="sm" variant="ghost" aria-label="Edit trade" onPress={() => handleEdit(tx)} className="min-h-7 min-w-7 text-dim hover:text-primary-text">
                                                                          <Pencil className="size-3.5" aria-hidden />
                                                                      </Button>
                                                                      <Button isIconOnly size="sm" variant="ghost" aria-label="Delete trade" onPress={() => handleDelete(tx.id)} className="min-h-7 min-w-7 text-dim hover:text-loss">
                                                                          <Trash2 className="size-3.5" aria-hidden />
                                                                      </Button>
                                                                  </div>
                                                              </td>
                                                            )}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </td>
                                );
                            }
                            return <></>;
                        }}
                    />
                 </RevealCard>
             ) : trades.isError || searching ? null : (
                 <EmptyState
                     title={hasSearchFilter ? 'No trades found' : 'No trades yet'}
                     detail={hasSearchFilter ? `No results for "${filterValue}"` : undefined}
                 />
             )}
            <TradeDialog
                isOpen={isDialogOpen}
                onClose={() => setIsDialogOpen(false)}
                onSubmit={handleSubmit}
                initialData={editingTrade}
            />
            <AlphaAlertDialog
                open={deleteConfirmation.open}
                onClose={cancelDelete}
                onConfirm={confirmDelete}
                title="Confirm Delete"
                description="Are you sure you want to delete this trade? This action cannot be undone."
                confirmLabel="Delete"
                status="danger"
                isPending={saving}
            />
            {/* Upload Preview Modal */}
            <UploadPreviewModal key={previewVersion}
                isOpen={isPreviewOpen}
                onClose={handleClosePreview}
                onConfirm={handleConfirmImport}
                trades={validatedTrades}
                discrepancies={discrepancies}
                summary={summary}
                isLoading={saving || isGlobalImporting}
                validationResults={symbolValidation}
                existingHoldings={existingHoldings}
            />
        </div>
    );
}
