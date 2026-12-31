'use client';
import TableSkeleton from '@/components/ui/TableSkeleton';

import { todayISTYmd } from '@/lib/tz';
import { useTransactions, invalidatePortfolioData } from '@/hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';

import EmptyState from '@/components/ui/EmptyState';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import React, { useState, useMemo, Fragment, useRef, useCallback } from 'react';
import { format } from 'date-fns';
import { ToggleButton } from '@mui/material';
import ViewListIcon from '@mui/icons-material/ViewList';
import CalendarViewMonthIcon from '@mui/icons-material/CalendarViewMonth';
import TradeDialog from '@/components/trades/TradeDialog';
import { TableVirtuoso } from 'react-virtuoso';
import { styled } from '@mui/material/styles';
import { rebuildAfterTrade, addTransaction, updateTransaction, deleteTransaction, validateSymbols, type SymbolValidationResult, processZerodhaUpload, getCurrentStockQuantities } from '../actions';
import { syncZerodhaOrdersNow } from '@/app/actions/auth';
import { useImport } from '@/context/ImportContext';
import { useLiveData } from '@/context/LiveDataContext';
import { validateTradebook, type ParsedTrade, type Discrepancy, type TradeSummary, detectDiscrepancies, generateSummary } from '@/lib/tradeValidation';
import { formatCurrency, formatNumber } from '@/lib/format';
import UploadPreviewModal from '@/components/trades/UploadPreviewModal';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import InputAdornment from '@mui/material/InputAdornment';
import IconButton from '@mui/material/IconButton';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';

import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import SyncIcon from '@mui/icons-material/Sync';
import CircularProgress from '@mui/material/CircularProgress';
import FileUploadIcon from '@mui/icons-material/FileUpload';

import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';

import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Snackbar from '@mui/material/Snackbar';
import Alert from '@mui/material/Alert';
import { Transaction } from '@prisma/client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faFile, 
  faCircleCheck, 
  faClipboardCheck, 
  faTriangleExclamation, 
  faCheckCircle,
} from '@fortawesome/free-solid-svg-icons';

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
const VirtuosoScroller = React.forwardRef<HTMLDivElement, React.ComponentProps<typeof TableContainer>>((props, ref) => (
    <TableContainer component={Paper} {...props} ref={ref} sx={{ overscrollBehavior: 'contain', boxShadow: 'none', backgroundColor: 'transparent' }} />
));
VirtuosoScroller.displayName = 'VirtuosoScroller';

const VirtuosoTable = (props: React.ComponentProps<typeof Table>) => (
    <Table {...props} sx={{
        borderCollapse: 'separate', tableLayout: 'fixed', fontVariantNumeric: 'tabular-nums',
        minWidth: 440,
        '&:has(> thead > tr > th:nth-child(8))': { minWidth: 820 },
        '& > :is(thead, tbody) > tr > .MuiTableCell-root:not([colspan])': {
            px: 1.25, py: 1, whiteSpace: 'nowrap',
            '&:first-child': { px: 0, textAlign: 'center' },
            '&:last-child': { pr: 2 },
        },
        '& > thead > tr > th': {
            bgcolor: 'var(--card)', color: 'var(--muted-foreground)', fontWeight: 600,
            textTransform: 'uppercase', fontSize: '0.75rem',
            borderBottom: '1px solid var(--border-subtle)',
        },
    }} />
);

const VirtuosoTableHead = React.forwardRef<HTMLTableSectionElement, React.ComponentProps<typeof TableHead>>((props, ref) => (
    <TableHead {...props} ref={ref} sx={{ zIndex: 50 }} />
));
VirtuosoTableHead.displayName = 'VirtuosoTableHead';

const VirtuosoTableBody = React.forwardRef<HTMLTableSectionElement, React.ComponentProps<typeof TableBody>>((props, ref) => (
    <TableBody {...props} ref={ref} />
));
VirtuosoTableBody.displayName = 'VirtuosoTableBody';

const StyledTableRow = styled(TableRow)(() => ({
    '&:hover': {
        backgroundColor: 'color-mix(in srgb, var(--highlight) 2%, transparent)',
    },
}));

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

    // Snackbar State
    const [snackbar, setSnackbar] = useState<{
        open: boolean;
        message: string;
        severity: 'success' | 'error' | 'info';
    }>({ open: false, message: '', severity: 'success' });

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
                setSnackbar({ open: true, message: 'Save failed. Check the details and retry.', severity: 'error' });
                return false;
            }
            if (result.status === 'recalculate') setNeedsRebuild(true);
            else setSnackbar({ open: true, message, severity: 'success' });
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
            currentFile = fileOrEvent;
        } else if (fileOrEvent && 'preventDefault' in fileOrEvent) {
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
        setSnackbar({ open: true, message: 'Syncing today’s executed Zerodha orders…', severity: 'info' });
        try {
            const result = await syncZerodhaOrdersNow();
            setSnackbar({
                open: true,
                message: result.message,
                severity: result.success ? 'success' : 'error',
            });
        } catch {
            setSnackbar({ open: true, message: 'Could not confirm the sync. Check your trades before retrying.', severity: 'error' });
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
                <Alert severity="warning" action={<Button disabled={saving} onClick={async () => {
                    setSaving(true);
                    try {
                        await rebuildAfterTrade();
                        void invalidatePortfolioData(queryClient);
                        setNeedsRebuild(false);
                    } catch {
                        setSnackbar({ open: true, message: 'Recalculation failed. Retry when connected.', severity: 'error' });
                    } finally { setSaving(false); }
                }}>Retry calculation</Button>}>
                    Trades saved. Portfolio totals need recalculation.
                </Alert>
            )}
            <Dialog open={uncertain}>
                <DialogTitle>Check saved trades</DialogTitle>
                <DialogContent>The server response was lost. Review the refreshed transactions before submitting again.</DialogContent>
                <DialogActions><Button onClick={() => {
                    setUncertain(false);
                    setIsDialogOpen(false);
                    cancelDelete();
                    handleClosePreview();
                    void trades.refetch();
                }}>Review transactions</Button></DialogActions>
            </Dialog>
            {/* Header and Actions Row */}
            <div className="page-toolbar shrink-0 max-sm:flex-col max-sm:items-stretch!">
                <h1 className="page-title shrink-0">
                    <span className="gradient-text">Trades</span>
                </h1>

                <div className="flex min-w-0 flex-1 items-center max-sm:flex-wrap max-sm:justify-between sm:justify-end gap-1 md:gap-2.5">
                    <TextField
                        placeholder="Search by symbol"
                        value={filterValue}
                        onChange={(e) => {
                            setFilterValue(e.target.value);
                        }}
                        sx={{ minWidth: 0, flex: '0 1 300px', '@media (width < 40rem)': { flexBasis: '100%' } }}
                        variant="outlined"
                        size="small"
                        slotProps={{
                            input: {
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <SearchIcon sx={{ color: 'gray' }} />
                                    </InputAdornment>
                                ),
                                endAdornment: filterValue && (
                                    <InputAdornment position="end">
                                        <IconButton onClick={() => setFilterValue("")} size="small">
                                            <CloseIcon sx={{ color: 'gray' }} />
                                        </IconButton>
                                    </InputAdornment>
                                ),
                                sx: { 
                                    backgroundColor: 'var(--glass-fill)',
                                    borderRadius: 'var(--radius-control)',
                                    '& fieldset': { borderColor: 'var(--border)' },
                                    color: 'var(--highlight)',
                                    height: 'var(--control-height)',
                                }
                            }
                        }}
                    />

                    <SegmentedControl
                        value={viewMode}
                        exclusive
                        onChange={(e, newMode) => {
                            if (newMode) {
                                setViewMode(newMode);
                            }
                        }}
                        aria-label="view mode"
                        sx={{ flexShrink: 0 }}
                    >
                        <ToggleButton value="default" aria-label="Trade list">
                            <ViewListIcon sx={{ mr: { xs: 0, md: 1 }, fontSize: 20 }} />
                            <span className="hidden md:inline">Trade list</span>
                        </ToggleButton>
                        <ToggleButton value="daily" aria-label="Daily summary">
                            <CalendarViewMonthIcon sx={{ mr: { xs: 0, md: 1 }, fontSize: 20 }} />
                            <span className="hidden md:inline">Daily summary</span>
                        </ToggleButton>
                    </SegmentedControl>

                    {!privacyMode && (
                      <>
                        <Tooltip title="Add Trade">
                            <IconButton 
                                onClick={handleAdd}
                                aria-label="Add trade"
                                sx={{ 
                                    background: 'linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-mid) 100%)',
                                    borderRadius: 'var(--radius-control)',
                                    color: 'var(--highlight)',
                                    width: 'var(--control-height)',
                                    height: 'var(--control-height)',
                                    '&:hover': {
                                        opacity: 0.9,
                                    }
                                }}
                            >
                                <AddIcon />
                            </IconButton>
                        </Tooltip>

                        <Tooltip title="Upload CSV">
                            <IconButton 
                                onClick={() => setShowUploadSection(!showUploadSection)}
                                aria-label="Upload CSV"
                                sx={{ 
                                    background: showUploadSection ? 'linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-mid) 100%)' : 'var(--border-subtle)',
                                    borderRadius: 'var(--radius-control)',
                                    color: showUploadSection ? 'var(--highlight)' : 'color-mix(in srgb, var(--highlight) 70%, transparent)',
                                    border: '1px solid',
                                    borderColor: showUploadSection ? 'transparent' : 'color-mix(in srgb, var(--highlight) 20%, transparent)',
                                    width: 'var(--control-height)',
                                    height: 'var(--control-height)',
                                    '&:hover': {
                                        backgroundColor: showUploadSection ? undefined : 'var(--border)',
                                        borderColor: 'color-mix(in srgb, var(--highlight) 40%, transparent)',
                                    }
                                }}
                            >
                                <FileUploadIcon />
                            </IconButton>
                        </Tooltip>

                        <Tooltip title="Sync Orders from Zerodha">
                            <IconButton 
                                aria-label="Sync orders from Zerodha"
                                onClick={handleSyncOrders}
                                disabled={isSyncing || isGlobalImporting}
                                sx={{ 
                                    background: isSyncing ? 'color-mix(in srgb, var(--primary) 30%, transparent)' : 'var(--border-subtle)',
                                    borderRadius: 'var(--radius-control)',
                                    color: isSyncing ? 'var(--primary-text)' : 'color-mix(in srgb, var(--highlight) 70%, transparent)',
                                    border: '1px solid',
                                    borderColor: isSyncing ? 'color-mix(in srgb, var(--primary) 50%, transparent)' : 'color-mix(in srgb, var(--highlight) 20%, transparent)',
                                    width: 'var(--control-height)',
                                    height: 'var(--control-height)',
                                    '&:hover': {
                                        backgroundColor: 'color-mix(in srgb, var(--primary) 20%, transparent)',
                                        borderColor: 'color-mix(in srgb, var(--primary) 50%, transparent)',
                                    },
                                    '&.Mui-disabled': {
                                        color: 'color-mix(in srgb, var(--highlight) 30%, transparent)',
                                    }
                                }}
                            >
                                {isSyncing ? (
                                    <CircularProgress size={20} color="inherit" />
                                ) : (
                                    <SyncIcon />
                                )}
                            </IconButton>
                        </Tooltip>
                      </>
                    )}
                </div>
            </div>
            <Collapse in={showUploadSection && !privacyMode} mountOnEnter unmountOnExit sx={{ flexShrink: 0, maxHeight: '55%', overflowY: 'auto' }}>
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
                                        <FontAwesomeIcon icon={faFile} className="text-primary-text text-lg" />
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
                                        <FontAwesomeIcon icon={faCircleCheck} className="text-gain text-lg" />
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
                            <div className="p-3 rounded-lg bg-gradient-to-r from-success/10 to-chart-6/10 border border-success/30 animate-fade-in">
                                <div className="flex items-center gap-2">
                                    <FontAwesomeIcon icon={faCheckCircle} className="text-gain text-xl alpha-detail" />
                                    <div>
                                        <p className="font-semibold text-sm text-gain">{uploadMessage}</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {uploadStatus === 'error' && (
                            <div className="p-3 rounded-lg bg-gradient-to-r from-destructive/10 to-caution/10 border border-destructive/30 animate-fade-in">
                                <div className="flex items-center gap-2">
                                    <FontAwesomeIcon icon={faTriangleExclamation} className="text-loss text-xl" />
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
                                onClick={() => {
                                    if (file && !['validating', 'uploading', 'processing'].includes(uploadStatus)) {
                                        handleValidateAndPreview({ preventDefault: () => {} } as React.FormEvent);
                                    }
                                }}
                                disabled={!file || ['validating', 'uploading', 'processing'].includes(uploadStatus)}
                                className="w-full btn-gradient font-semibold shadow-lg hover:shadow-primary/25 py-3 text-sm"
                                variant="contained"
                                sx={{ 
                                    background: 'linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-mid) 100%)',
                                    '&:disabled': { opacity: 0.5, cursor: 'not-allowed', background: 'gray' }
                                }}
                            >
                                {['validating', 'uploading', 'processing'].includes(uploadStatus) ? (
                                    <div className="flex items-center gap-2">
                                        <CircularProgress size={16} color="inherit" />
                                        <span>
                                            {uploadStatus === 'validating' ? 'Validating...' : 'Processing...'}
                                        </span>
                                    </div>
                                ) : (
                                    <span className="flex items-center gap-2">
                                        <FontAwesomeIcon icon={faClipboardCheck} />
                                        Validate & Preview
                                    </span>
                                )}
                            </Button>
                        )}

                        {uploadStatus === 'success' && (
                            <Button
                                onClick={handleUploadReset}
                                variant="outlined"
                                className="w-full text-muted-foreground hover:text-foreground border-highlight/20 hover:border-highlight/40 py-3 text-sm"
                                sx={{ borderColor: 'color-mix(in srgb, var(--highlight) 20%, transparent)', color: 'color-mix(in srgb, var(--highlight) 70%, transparent)', '&:hover': { color: 'var(--highlight)', borderColor: 'color-mix(in srgb, var(--highlight) 40%, transparent)', backgroundColor: 'var(--glass-fill)' } }}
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
            </Collapse>
            {trades.isError && <button onClick={() => trades.isFetchNextPageError ? trades.fetchNextPage() : trades.refetch()}>Could not load trades. Retry</button>}
            {searching && <span role="status" className="text-xs text-muted-foreground">Searching trades…</span>}
            {trades.isPending ? <TableSkeleton className="min-h-0 flex-1 animate-pulse" rows={16} cols={9} /> :
             flattenedItems.length > 0 ? (
                 <Paper className="glass-card" aria-busy={searching} inert={searching} sx={{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none', overflow: 'hidden' }}>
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
                            TableRow: StyledTableRow, // Using styled row directly
                        }}
                        fixedHeaderContent={() => (
                           <TableRow>
                                <TableCell width={44} />
                                <TableCell width={viewMode === 'default' ? '15%' : '30%'}>Date</TableCell>
                                {viewMode === 'default' ? (
                                    <>
                                        <TableCell>Symbol</TableCell>
                                        <TableCell width="10%" align="center">Type</TableCell>
                                        {!privacyMode && <TableCell width="11%" align="right">Total Qty</TableCell>}
                                        <TableCell width="13%" align="right">Avg Price</TableCell>
                                        {!privacyMode && <TableCell width="16%" align="right">Total Amount</TableCell>}
                                        {!privacyMode && <TableCell width={116} align="center">Actions</TableCell>}
                                    </>
                                ) : (
                                    <>
                                        <TableCell align="center">Transactions</TableCell>
                                        {!privacyMode && <TableCell align="right">Net Cashflow</TableCell>}
                                    </>
                                )}
                           </TableRow>
                        )}
                        itemContent={(index, item: FlatItem) => {
                            if (item.type === 'group') {
                                const group = item.data;
                                const isExpanded = expandedGroups.has(group.id);
                                const hasMultiple = group.transactions.length > 1;

                                return (
                                    <>
                                        <TableCell sx={{ borderBottom: 'none' }}>
                                            {hasMultiple && (
                                                <IconButton aria-label="expand row" size="small" onClick={(e) => { e.stopPropagation(); toggleGroup(group.id); }}>
                                                    <KeyboardArrowDownIcon sx={{ color: 'var(--axis)', transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 180ms var(--ease-alpha)' }} />
                                                </IconButton>
                                            )}
                                        </TableCell>
                                        <TableCell sx={{ color: 'var(--subtle)', borderBottom: 'none' }}>
                                            {format(group.date, 'dd MMM yyyy')}
                                        </TableCell>
                                        <TableCell sx={{ borderBottom: 'none' }}>
                                            <div className="flex items-center gap-2">
                                                <span className="font-semibold text-foreground whitespace-normal [overflow-wrap:anywhere]" title={group.symbol}>
                                                    {group.symbol}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell align="center" sx={{ borderBottom: 'none' }}>
                                            <div className={`
                                                inline-flex items-center px-2 py-0.5 rounded text-xs font-bold
                                                ${group.type === 'BUY' ? 'bg-success/10 text-gain' : 'bg-destructive/10 text-loss'}
                                            `}>
                                                {group.type}
                                            </div>
                                        </TableCell>
                                        {!privacyMode && <TableCell align="right" sx={{ color: 'var(--subtle)', borderBottom: 'none' }}>{formatNumber(group.quantity, 0, 0)}</TableCell>}
                                        <TableCell align="right" sx={{ color: 'var(--subtle)', borderBottom: 'none' }}>{formatCurrency(group.avgPrice, 2, 2)}</TableCell>
                                        {!privacyMode && (
                                          <TableCell align="right" sx={{ color: 'var(--muted-foreground)', borderBottom: 'none' }}>
                                              {formatCurrency(group.totalAmount, 0, 0)}
                                          </TableCell>
                                        )}
                                        {!privacyMode && (
                                          <TableCell align="center" sx={{ color: 'gray', borderBottom: 'none' }}>
                                              {hasMultiple ? group.transactions.length : (
                                                  <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1 }}>
                                                      <Tooltip title="Edit trade">
                                                          <IconButton 
                                                              onClick={() => handleEdit(group.transactions[0])}
                                                              size="small"
                                                              sx={{ color: 'var(--muted-foreground)', '&:hover': { color: 'var(--primary-text)' } }}
                                                          >
                                                              <EditIcon fontSize="small" />
                                                          </IconButton>
                                                      </Tooltip>
                                                      <Tooltip title="Delete trade">
                                                          <IconButton 
                                                              onClick={() => handleDelete(group.transactions[0].id)}
                                                              size="small"
                                                              sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--loss)' } }}
                                                          >
                                                              <DeleteIcon sx={{ fontSize: 16 }} />
                                                          </IconButton>
                                                      </Tooltip>
                                                  </Box>
                                              )}
                                          </TableCell>
                                        )}
                                    </>
                                );
                            } else if (item.type === 'group-detail') {
                                const group = item.parent;
                                return (
                                    <TableCell style={{ paddingBottom: 0, paddingTop: 0, borderBottom: '1px solid var(--border-subtle)' }} colSpan={privacyMode ? 5 : 8}>
                                        <Box sx={{ margin: 1 }}>
                                            <Table size="small" aria-label="purchases">
                                                <TableHead>
                                                    <TableRow>
                                                        <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }}>Time/ID</TableCell>
                                                        {!privacyMode && <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="right">Qty</TableCell>}
                                                        <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="right">Price</TableCell>
                                                        {!privacyMode && <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="center">Actions</TableCell>}
                                                    </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                    {group.transactions.map((tx) => (
                                                        <TableRow key={tx.id}>
                                                            <TableCell component="th" scope="row" sx={{ color: 'var(--muted-foreground)', fontSize: '0.8rem' }}>
                                                                #{tx.id}
                                                            </TableCell>
                                                            {!privacyMode && <TableCell align="right" sx={{ color: 'var(--muted-foreground)', fontSize: '0.8rem' }}>{formatNumber(tx.quantity, 0, 0)}</TableCell>}
                                                            <TableCell align="right" sx={{ color: 'var(--muted-foreground)', fontSize: '0.8rem' }}>{formatCurrency(tx.price, 2, 2)}</TableCell>
                                                            {!privacyMode && (
                                                              <TableCell align="center">
                                                                      <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1 }}>
                                                                      <IconButton onClick={() => handleEdit(tx)} size="small" sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--primary-text)' } }}>
                                                                          <EditIcon sx={{ fontSize: 16 }} />
                                                                      </IconButton>
                                                                      <IconButton onClick={() => handleDelete(tx.id)} size="small" sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--loss)' } }}>
                                                                          <DeleteIcon sx={{ fontSize: 16 }} />
                                                                      </IconButton>
                                                                  </Box>
                                                              </TableCell>
                                                            )}
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </Box>
                                    </TableCell>
                                );
                            } else if (item.type === 'daily') {
                                const group = item.data;
                                const isExpanded = expandedDailyGroups.has(group.dateStr);

                                return (
                                    <>
                                        <TableCell sx={{ borderBottom: 'none' }}>
                                            <IconButton aria-label="expand row" size="small" onClick={(e) => { e.stopPropagation(); toggleDailyGroup(group.dateStr); }}>
                                                <KeyboardArrowDownIcon sx={{ color: 'var(--axis)', transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 180ms var(--ease-alpha)' }} />
                                            </IconButton>
                                        </TableCell>
                                        <TableCell sx={{ color: 'var(--subtle)', borderBottom: 'none' }}>
                                            {format(group.date, 'dd MMM yyyy')}
                                        </TableCell>
                                        <TableCell align="center" sx={{ color: 'var(--subtle)', borderBottom: 'none' }}>
                                            {group.count}
                                        </TableCell>
                                        {!privacyMode && (
                                          <TableCell align="right" sx={{ borderBottom: 'none' }}>
                                              <span className={group.netCashflow >= 0 ? 'text-gain' : 'text-loss'}>
                                                      {(group.netCashflow >= 0 ? '+' : '') + formatCurrency(Math.abs(group.netCashflow), 2, 2)}
                                              </span>
                                          </TableCell>
                                        )}
                                    </>
                                );
                            } else if (item.type === 'daily-detail') {
                                const group = item.parent;
                                return (
                                    <TableCell style={{ paddingBottom: 0, paddingTop: 0, borderBottom: '1px solid var(--border-subtle)' }} colSpan={privacyMode ? 3 : 4}>
                                        <Box sx={{ margin: 1.5, overflowX: 'auto' }}>
                                            <Table size="small">
                                                <TableHead>
                                                    <TableRow>
                                                        <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }}>Symbol</TableCell>
                                                        <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }}>Type</TableCell>
                                                        {!privacyMode && <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="right">Qty</TableCell>}
                                                        <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="right">Price</TableCell>
                                                        {!privacyMode && <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="right">Amount</TableCell>}
                                                        {!privacyMode && <TableCell sx={{ color: 'gray', fontSize: '0.7rem' }} align="center">Actions</TableCell>}
                                                    </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                    {group.transactions.map((tx) => (
                                                        <TableRow key={tx.id}>
                                                            <TableCell sx={{ color: 'var(--highlight)', fontSize: '0.8rem', fontWeight: 600 }}>{tx.symbol}</TableCell>
                                                            <TableCell>
                                                                <span className={`
                                                                    px-1.5 py-0.5 rounded text-[10px] font-bold
                                                                    ${tx.type === 'BUY' ? 'bg-success/10 text-gain' : 'bg-destructive/10 text-loss'}
                                                                `}>
                                                                    {tx.type}
                                                                </span>
                                                            </TableCell>
                                                            {!privacyMode && <TableCell align="right" sx={{ color: 'var(--muted-foreground)', fontSize: '0.8rem' }}>{formatNumber(tx.quantity, 0, 0)}</TableCell>}
                                                            <TableCell align="right" sx={{ color: 'var(--muted-foreground)', fontSize: '0.8rem' }}>{formatCurrency(tx.price, 2, 2)}</TableCell>
                                                            {!privacyMode && (
                                                              <TableCell align="right" sx={{ color: 'var(--muted-foreground)', fontSize: '0.8rem' }}>
                                                                  {formatCurrency(tx.quantity * tx.price, 2, 2)}
                                                              </TableCell>
                                                            )}
                                                            {!privacyMode && (
                                                              <TableCell align="center">
                                                                      <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1 }}>
                                                                      <IconButton onClick={() => handleEdit(tx)} size="small" sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--primary-text)' } }}>
                                                                          <EditIcon sx={{ fontSize: 16 }} />
                                                                      </IconButton>
                                                                      <IconButton onClick={() => handleDelete(tx.id)} size="small" sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--loss)' } }}>
                                                                          <DeleteIcon sx={{ fontSize: 16 }} />
                                                                      </IconButton>
                                                                  </Box>
                                                              </TableCell>
                                                            )}
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </Box>
                                    </TableCell>
                                );
                            }
                            return <></>; // Fallback
                        }}
                    />
                 </Paper>
             ) : trades.isError || searching ? null : (
                 <EmptyState
                     title={hasSearchFilter ? 'No trades found' : 'No trades yet'}
                     detail={hasSearchFilter ? `No results for "${filterValue}"` : undefined}
                 />
             )}
            {/* Pagination Removed */}
            <Box sx={{ display: 'none' }}>
                {/* Placeholder to keep layout if needed, but we removed it */}
            </Box>
            <TradeDialog 
                isOpen={isDialogOpen}
                onClose={() => setIsDialogOpen(false)}
                onSubmit={handleSubmit}
                initialData={editingTrade}
            />
            {/* Delete Confirmation Dialog */}
            <Dialog
               open={deleteConfirmation.open}
               onClose={saving ? undefined : cancelDelete}
               slotProps={{
                   paper: {
                       className: "glass-card",
                       sx: { 
                           backgroundColor: 'color-mix(in srgb, var(--popover) 95%, transparent)',
                           backdropFilter: 'blur(20px)',
                           border: '1px solid var(--glass-edge)',
                           color: 'var(--highlight)'
                       }
                   }
               }}
           >
               <DialogTitle sx={{ color: 'var(--highlight)' }}>Confirm Delete</DialogTitle>
               <DialogContent>
                   <div className="text-subtle">
                       Are you sure you want to delete this trade? This action cannot be undone.
                   </div>
               </DialogContent>
               <DialogActions sx={{ p: 2 }}>
                   <Button disabled={saving} onClick={cancelDelete} sx={{ color: 'gray' }}>
                       Cancel
                   </Button>
                   <Button loading={saving} onClick={confirmDelete} color="error" autoFocus>
                       Delete
                   </Button>
               </DialogActions>
           </Dialog>
            <Snackbar 
                key={snackbar.message}
                open={snackbar.open}
                autoHideDuration={isSyncing && snackbar.severity === 'info' ? null : 6000}
                onClose={() => setSnackbar(prev => ({ ...prev, open: false }))}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
                <Alert 
                    onClose={() => setSnackbar(prev => ({ ...prev, open: false }))} 
                    severity={snackbar.severity} 
                    sx={{ width: '100%' }}
                    variant="filled"
                >
                    {snackbar.message}
                </Alert>
            </Snackbar>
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
