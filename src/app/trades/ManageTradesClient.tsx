'use client';
import { TradesToolbar } from './TradesToolbar';
import { PendingTable } from '@/components/ui/PendingTable';
import { TextInput, ActionButton } from '@/components/ui/Controls';
import {
  List,
  CalendarDays,
  Plus,
  Upload,
  LoaderCircle,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Pencil,
  Trash2,
} from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { Disclosure, Toast } from '@/components/ui/Feedback';
import { Dialog } from '@/components/ui/Dialog';
import { Notice } from '@/components/ui/Notice';

import { todayISTYmd } from '@/lib/tz';
import { useTransactions, invalidatePortfolioData } from '@/hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';

import EmptyState from '@/components/ui/EmptyState';
import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';
import React, { useState, useMemo, Fragment, useRef, useCallback } from 'react';
import { formatMarketDate } from '@/lib/tz';

import TradeDialog from '@/components/trades/TradeDialog';
import { TableVirtuoso } from 'react-virtuoso';

import {
  addTransaction,
  updateTransaction,
  deleteTransaction,
  validateSymbols,
  type SymbolValidationResult,
  processZerodhaUpload,
  getCurrentStockQuantities,
} from '../actions';
import { syncZerodhaOrdersNow } from '@/app/actions/auth';
import { useImport } from '@/context/ImportContext';
import { useLiveData } from '@/context/LiveDataContext';
import { validateTradebook, type ParsedTrade } from '@/lib/tradeValidation';
import { formatCurrency, formatNumber } from '@/lib/format';
import UploadPreviewModal from '@/components/trades/UploadPreviewModal';

import { Transaction } from '@prisma/client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faFile,
  faCircleCheck,
  faClipboardCheck,
  faLightbulb,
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
const tradeComponents = {
  Table: ({ children, style }: React.ComponentProps<'table'>) => (
    <table style={style} className="alpha-table trades-table table-fixed">
      {children}
    </table>
  ),
};

// Types for flattened list
type FlatItem =
  | { type: 'group'; data: GroupedTransaction }
  | { type: 'group-detail'; parent: GroupedTransaction }
  | { type: 'daily'; data: DailyGroup }
  | { type: 'daily-detail'; parent: DailyGroup };

export default function ManageTradesClient({ initialMappings = {} }: { initialMappings?: Record<string, string> }) {
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Transaction | null>(null);
  const [filterValue, setFilterValue] = useState('');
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
    id: null,
  });

  // Snackbar State
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({ open: false, message: '', severity: 'success' });

  // Upload State
  const [file, setFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>('idle');
  const [uploadMessage, setUploadMessage] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Validation state
  const [validatedTrades, setValidatedTrades] = useState<ParsedTrade[]>([]);
  const uploadRequest = useRef(0);
  const [importError, setImportError] = useState('');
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
  const MASK = '••••';

  // Grouping Logic
  const groupedTransactions = useMemo(() => {
    if (!pages || viewMode !== 'default') return [];
    const groups = new Map<string, GroupedTransaction>();

    for (const page of pages)
      for (const t of page.rows) {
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
            transactions: [],
          });
        }

        const group = groups.get(key)!;
        group.transactions.push(t);
        group.quantity += t.quantity;
        group.totalAmount += t.quantity * t.price;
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

    for (const page of pages)
      for (const t of page.rows) {
        const dateStr = todayISTYmd(t.date);

        if (!groups.has(dateStr)) {
          groups.set(dateStr, {
            dateStr,
            date: new Date(t.date),
            transactions: [],
            netCashflow: 0,
            count: 0,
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
      groupedTransactions.forEach((group) => {
        result.push({ type: 'group', data: group });
        if (expandedGroups.has(group.id)) {
          result.push({ type: 'group-detail', parent: group });
        }
      });
    } else {
      dailyGroups.forEach((group) => {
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

  const [deleting, setDeleting] = useState(false);
  const confirmDelete = useCallback(async () => {
    if (deleting || deleteConfirmation.id == null) return;
    setDeleting(true);
    try {
      await deleteTransaction(deleteConfirmation.id);
      void invalidatePortfolioData(queryClient);
      setSnackbar({ open: true, message: 'Trade deleted successfully', severity: 'success' });
    } catch (error) {
      console.error('Failed to delete trade', error);
      setSnackbar({ open: true, message: 'Failed to delete trade', severity: 'error' });
    } finally {
      setDeleting(false);
    }
    setDeleteConfirmation({ open: false, id: null });
  }, [deleting, deleteConfirmation.id, queryClient]);

  const cancelDelete = useCallback(() => {
    setDeleteConfirmation({ open: false, id: null });
  }, []);

  const handleSubmit = useCallback(
    async (data: Parameters<typeof addTransaction>[0]) => {
      try {
        if (editingTrade) {
          await updateTransaction(editingTrade.id, data);
          setSnackbar({ open: true, message: 'Trade updated successfully', severity: 'success' });
        } else {
          await addTransaction(data);
          setSnackbar({ open: true, message: 'Trade added successfully', severity: 'success' });
        }
        void invalidatePortfolioData(queryClient);
      } catch (error) {
        console.error('Failed to save trade', error);
        throw error;
      }
    },
    [editingTrade, queryClient]
  );

  const toggleGroup = useCallback((groupId: string) => {
    setExpandedGroups((prev) => {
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
    setExpandedDailyGroups((prev) => {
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
    if (!fileToValidate.name.toLowerCase().endsWith('.csv')) {
      return { valid: false, error: 'Please upload a CSV file' };
    }
    if (fileToValidate.size > 10 * 1024 * 1024) {
      return { valid: false, error: 'File size must be less than 10MB' };
    }
    return { valid: true };
  };

  const handleValidateAndPreview = async (currentFile: File | null) => {
    const request = ++uploadRequest.current;
    if (!currentFile) {
      setUploadStatus('idle');
      return;
    }

    setUploadStatus('validating');
    setUploadMessage('Parsing and validating trades...');
    setUploadProgress(20);

    try {
      const csvContent = await currentFile.text();
      if (request !== uploadRequest.current) return;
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
      const mappedTrades = result.trades.map((t) => {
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
        const uniqueInputsMap = new Map<string, { symbol: string; isin?: string }>();
        mappedTrades.forEach((t) => {
          // Collect ISIN data
          if (!uniqueInputsMap.has(t.symbol) || (t.isin && !uniqueInputsMap.get(t.symbol)?.isin)) {
            uniqueInputsMap.set(t.symbol, { symbol: t.symbol, isin: t.isin });
          }
        });

        // Call validation with objects including ISIN
        validationResults = await validateSymbols(Array.from(uniqueInputsMap.values()));

        // Apply Auto-Resolutions
        const autoResolutions = new Map<string, string>();
        validationResults.forEach((res) => {
          if (res.resolvedSymbol && res.originalSymbol) {
            autoResolutions.set(res.originalSymbol, res.resolvedSymbol);
          }
        });

        if (autoResolutions.size > 0) {
          autoResolvedTrades = mappedTrades.map((t) => {
            const newSym = autoResolutions.get(t.symbol);
            return newSym ? { ...t, symbol: newSym } : t;
          });
        }
      } catch (err) {
        console.error('Symbol validation failed (non-blocking):', err);
      }

      if (request !== uploadRequest.current) return;
      // Fetch existing stock quantities to use as starting balance for discrepancy detection
      setUploadMessage('Checking against existing holdings...');
      let fetchedHoldings: Record<string, number> = {};
      try {
        fetchedHoldings = await getCurrentStockQuantities();
      } catch (err) {
        console.error('Failed to fetch existing holdings (non-blocking):', err);
      }
      if (request !== uploadRequest.current) return;
      setExistingHoldings(fetchedHoldings);

      setValidatedTrades(autoResolvedTrades);
      setImportError('');
      setSymbolValidation(validationResults);

      setUploadStatus('preview');
      setIsPreviewOpen(true);
      setUploadProgress(0);
    } catch (error: unknown) {
      if (request !== uploadRequest.current) return;
      console.error(error);
      const errorMessage = error instanceof Error ? error.message : 'An error occurred while processing the file';
      setUploadStatus('error');
      setUploadMessage(errorMessage);
      setUploadProgress(0);
    }
  };

  const handleFile = (selectedFile: File) => {
    setUploadStatus('validating');
    setUploadMessage('Validating file...');

    ++uploadRequest.current;
    setFile(null);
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
      e.target.value = '';
    }
  };

  const handleConfirmImport = async (selected: ParsedTrade[], mappings?: Record<string, string>) => {
    if (!selected.length || uploadStatus === 'uploading' || isGlobalImporting) return;
    setUploadStatus('uploading');
    setImportError('');
    const formData = new FormData();
    formData.append('trades_json', JSON.stringify(selected));
    if (mappings) formData.append('mappings', JSON.stringify(mappings));
    try {
      const result = await processZerodhaUpload(formData);
      void invalidatePortfolioData(queryClient);
      setIsPreviewOpen(false);
      setShowUploadSection(false);
      handleUploadReset();
      setSnackbar({
        open: true,
        message: result.count ? `Imported ${result.count} trades` : 'No new trades',
        severity: 'success',
      });
    } catch {
      setUploadStatus('preview');
      setImportError('Import could not be confirmed. Check your trades before retrying.');
    }
  };

  const handleClosePreview = () => {
    setIsPreviewOpen(false);
    setUploadStatus('idle');
    setUploadProgress(0);
  };

  const handleUploadReset = () => {
    setFile(null);
    setUploadStatus('idle');
    setUploadMessage('');
    setUploadProgress(0);
    setValidatedTrades([]);
    ++uploadRequest.current;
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
      setSnackbar({
        open: true,
        message: 'Could not confirm the sync. Check your trades before retrying.',
        severity: 'error',
      });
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
      <TradesToolbar
        search={
          <TextInput
            aria-label="Search trades"
            placeholder="Symbol"
            type="search"
            className="alpha-field"
            value={filterValue}
            onChange={(e) => {
              setFilterValue(e.target.value);
            }}
          />
        }
      >
        {' '}
        <SegmentedControl
          value={viewMode}
          onValueChange={(newMode) => {
            if (newMode) {
              setViewMode(newMode);
            }
          }}
          aria-label="view mode"
          className="shrink-0"
        >
          <ToggleButton value="default" aria-label="Default" title="Default">
            <List size={20} />
            <span className="hidden md:inline">Default</span>
          </ToggleButton>
          <ToggleButton value="daily" aria-label="Daily Summary" title="Daily Summary">
            <CalendarDays size={20} />
            <span className="hidden md:inline">Daily Summary</span>
          </ToggleButton>
        </SegmentedControl>
        <IconButton className="bg-primary/15 text-primary-text" onPress={handleAdd} aria-label="Add trade">
          <Plus size={16} />
        </IconButton>
        <IconButton
          className="text-brand-secondary-light bg-brand-secondary/10"
          onPress={() => setShowUploadSection(!showUploadSection)}
          aria-label="Upload CSV"
        >
          <Upload size={16} />
        </IconButton>
        <IconButton
          className="text-gain bg-success/10"
          onPress={handleSyncOrders}
          isDisabled={isSyncing || isGlobalImporting}
          aria-label="Sync orders from Zerodha"
        >
          {isSyncing ? <LoaderCircle size={20} className="animate-spin" /> : <RefreshCw size={16} />}
        </IconButton>
      </TradesToolbar>
      <Disclosure open={showUploadSection}>
        <div className="glass-card max-h-[50dvh] overflow-y-auto p-2 sm:p-4 space-y-2 sm:space-y-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleValidateAndPreview(file);
            }}
            className="space-y-3"
          >
            {/* File Selection Zone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className={`
                                relative p-4 rounded-xl border-2 border-dashed transition-all duration-300 cursor-pointer
                                ${
                                  uploadStatus === 'error'
                                    ? 'border-destructive/50 bg-destructive/5'
                                    : uploadStatus === 'success'
                                      ? 'border-success/50 bg-success/5'
                                      : 'border-highlight/20 hover:border-primary/50 hover:bg-glass-fill'
                                }
                            `}
            >
              <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileChange} className="hidden" />

              {!file ? (
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-primary/20 to-brand-secondary/20 flex items-center justify-center border border-border">
                    <FontAwesomeIcon icon={faFile} className="text-primary-text text-lg" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">Select Zerodha tradebook</h3>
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
                    <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
                  </div>
                  {uploadStatus === 'idle' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUploadReset();
                      }}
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
              <div className="space-y-1 animate-fade-in">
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
                  <FontAwesomeIcon icon={faCheckCircle} className="text-gain text-xl" />
                  <div>
                    <p className="font-semibold text-sm text-gain">{uploadMessage}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Your trades have been added to the portfolio</p>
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
              <ActionButton
                type="button"
                className="w-full btn-gradient font-semibold shadow-lg hover:shadow-primary/25 py-3 text-sm"
                onPress={() => {
                  if (file && !['validating', 'uploading', 'processing'].includes(uploadStatus)) {
                    void handleValidateAndPreview(file);
                  }
                }}
                isDisabled={!file || ['validating', 'uploading', 'processing'].includes(uploadStatus)}
              >
                {['validating', 'uploading', 'processing'].includes(uploadStatus) ? (
                  <div className="flex items-center gap-2">
                    <LoaderCircle size={16} className="animate-spin" />
                    <span>{uploadStatus === 'validating' ? 'Validating...' : 'Processing...'}</span>
                  </div>
                ) : (
                  <span className="flex items-center gap-2">
                    <FontAwesomeIcon icon={faClipboardCheck} />
                    Validate & Preview
                  </span>
                )}
              </ActionButton>
            )}

            {uploadStatus === 'success' && (
              <ActionButton
                className="w-full text-muted-foreground hover:text-foreground border-highlight/20 hover:border-highlight/40 py-3 text-sm"
                onPress={handleUploadReset}
              >
                Upload Another
              </ActionButton>
            )}
          </form>

          {/* Help Text */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-2 rounded-lg bg-glass-fill border border-border">
            <div>
              <h3 className="text-xs font-semibold text-subtle flex items-center gap-1.5">
                <FontAwesomeIcon icon={faLightbulb} className="text-notice-text" />
                Need to export your trades?
              </h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Download your tradebook from Zerodha Console</p>
            </div>
            <a
              href="https://console.zerodha.com/reports/tradebook"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-md bg-primary/10 text-primary-text hover:bg-primary/20 hover:text-primary-light text-[10px] font-medium transition-all border border-primary/20 hover:border-primary/40"
            >
              Open console
            </a>
          </div>
        </div>
      </Disclosure>
      {trades.isError && (
        <button onClick={() => (trades.isFetchNextPageError ? trades.fetchNextPage() : trades.refetch())}>
          Could not load trades. Retry
        </button>
      )}
      {searching && (
        <span role="status" className="text-xs text-muted-foreground">
          Searching trades…
        </span>
      )}
      {trades.isPending ? (
        <PendingTable header={renderHeader(viewMode)} className="min-h-0 flex-1" />
      ) : flattenedItems.length > 0 ? (
        <div aria-busy={searching} inert={searching} className="glass-card min-h-0 min-w-0 flex-1 overflow-hidden">
          <TableVirtuoso
            data={flattenedItems}
            endReached={() => {
              if (!searching && trades.hasNextPage && !trades.isFetching) void trades.fetchNextPage();
            }}
            components={tradeComponents}
            fixedHeaderContent={() => renderHeader(viewMode)}
            itemContent={(index, item: FlatItem) => {
              if (item.type === 'group') {
                const group = item.data;
                const isExpanded = expandedGroups.has(group.id);
                const hasMultiple = group.transactions.length > 1;

                return (
                  <>
                    <td>
                      {hasMultiple && (
                        <IconButton
                          onPress={() => {
                            toggleGroup(group.id);
                          }}
                          aria-label="expand row"
                        >
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </IconButton>
                      )}
                    </td>
                    <td>{formatMarketDate(group.date, 'dd MMM yyyy')}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span
                          className="font-semibold text-foreground whitespace-normal [overflow-wrap:anywhere]"
                          title={group.symbol}
                        >
                          {group.symbol}
                        </span>
                      </div>
                    </td>
                    <td align="center">
                      <div
                        className={`
                                                inline-flex items-center px-2 py-0.5 rounded text-xs font-bold
                                                ${group.type === 'BUY' ? 'bg-success/10 text-gain' : 'bg-destructive/10 text-loss'}
                                            `}
                      >
                        {group.type}
                      </div>
                    </td>
                    <td align="right">{privacyMode ? MASK : formatNumber(group.quantity, 0, 0)}</td>
                    <td align="right">{formatCurrency(group.avgPrice, 2, 2)}</td>
                    <td align="right">{privacyMode ? MASK : formatCurrency(group.totalAmount, 0, 0)}</td>
                    <td align="center">
                      {hasMultiple ? (
                        group.transactions.length
                      ) : (
                        <div className="flex justify-center gap-1">
                          <IconButton
                            className="hover:text-primary-text"
                            onPress={() => handleEdit(group.transactions[0])}
                            aria-label="Edit trade"
                          >
                            <Pencil size={16} />
                          </IconButton>

                          <IconButton
                            className="text-loss"
                            onPress={() => handleDelete(group.transactions[0].id)}
                            aria-label="Delete"
                          >
                            <Trash2 size={16} />
                          </IconButton>
                        </div>
                      )}
                    </td>
                  </>
                );
              } else if (item.type === 'group-detail') {
                const group = item.parent;
                return (
                  <td
                    style={{ paddingBottom: 0, paddingTop: 0, borderBottom: '1px solid var(--border-subtle)' }}
                    colSpan={8}
                  >
                    <div className="m-2 overflow-x-auto">
                      <table className="alpha-table">
                        <thead>
                          <tr>
                            <th>Time/ID</th>
                            <th align="right">Qty</th>
                            <th align="right">Price</th>
                            <th align="center">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.transactions.map((tx) => (
                            <tr key={tx.id}>
                              <th scope="row">#{tx.id}</th>
                              <td align="right">{privacyMode ? MASK : formatNumber(tx.quantity, 0, 0)}</td>
                              <td align="right">{formatCurrency(tx.price, 2, 2)}</td>
                              <td align="center">
                                <div className="flex justify-center gap-1">
                                  <IconButton
                                    className="hover:text-primary-text"
                                    onPress={() => handleEdit(tx)}
                                    aria-label="Edit trade"
                                  >
                                    <Pencil size={16} />
                                  </IconButton>
                                  <IconButton
                                    className="text-loss"
                                    onPress={() => handleDelete(tx.id)}
                                    aria-label="Delete"
                                  >
                                    <Trash2 size={16} />
                                  </IconButton>
                                </div>
                              </td>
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
                    <td>
                      <IconButton
                        onPress={() => {
                          toggleDailyGroup(group.dateStr);
                        }}
                        aria-label="expand row"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </IconButton>
                    </td>
                    <td>{formatMarketDate(group.date, 'dd MMM yyyy')}</td>
                    <td align="center">{group.count}</td>
                    <td align="right">
                      <span className={group.netCashflow >= 0 ? 'text-gain' : 'text-loss'}>
                        {privacyMode
                          ? MASK
                          : (group.netCashflow >= 0 ? '+' : '') + formatCurrency(Math.abs(group.netCashflow), 2, 2)}
                      </span>
                    </td>
                  </>
                );
              } else if (item.type === 'daily-detail') {
                const group = item.parent;
                return (
                  <td
                    style={{ paddingBottom: 0, paddingTop: 0, borderBottom: '1px solid var(--border-subtle)' }}
                    colSpan={4}
                  >
                    <div className="m-2 overflow-x-auto">
                      <table className="alpha-table">
                        <thead>
                          <tr>
                            <th>Symbol</th>
                            <th>Type</th>
                            <th align="right">Qty</th>
                            <th align="right">Price</th>
                            <th align="right">Amount</th>
                            <th align="center">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.transactions.map((tx) => (
                            <tr key={tx.id}>
                              <td>{tx.symbol}</td>
                              <td>
                                <span
                                  className={`
                                                                    px-1.5 py-0.5 rounded text-[10px] font-bold
                                                                    ${tx.type === 'BUY' ? 'bg-success/10 text-gain' : 'bg-destructive/10 text-loss'}
                                                                `}
                                >
                                  {tx.type}
                                </span>
                              </td>
                              <td align="right">{privacyMode ? MASK : formatNumber(tx.quantity, 0, 0)}</td>
                              <td align="right">{formatCurrency(tx.price, 2, 2)}</td>
                              <td align="right">{privacyMode ? MASK : formatCurrency(tx.quantity * tx.price, 2, 2)}</td>
                              <td align="center">
                                <div className="flex justify-center gap-1">
                                  <IconButton
                                    className="hover:text-primary-text"
                                    onPress={() => handleEdit(tx)}
                                    aria-label="Edit trade"
                                  >
                                    <Pencil size={16} />
                                  </IconButton>
                                  <IconButton
                                    className="text-loss"
                                    onPress={() => handleDelete(tx.id)}
                                    aria-label="Delete"
                                  >
                                    <Trash2 size={16} />
                                  </IconButton>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </td>
                );
              }
              return <></>; // Fallback
            }}
          />
        </div>
      ) : trades.isError || searching ? null : (
        <EmptyState
          title={hasSearchFilter ? 'No trades found' : 'No trades yet'}
          detail={
            hasSearchFilter ? `No results for "${filterValue}"` : 'Get started by adding a new trade or uploading a CSV'
          }
        />
      )}
      <TradeDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        onSubmit={handleSubmit}
        initialData={editingTrade}
      />
      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteConfirmation.open}
        size="default"
        onOpenChange={(next) => {
          if (!next && !deleting) cancelDelete();
        }}
        title={<div className="flex flex-wrap items-center gap-2">Confirm Delete</div>}
      >
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <div className="text-subtle">Deleting this trade cannot be undone.</div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton autoFocus isDisabled={deleting} onPress={cancelDelete}>
            Cancel
          </ActionButton>
          <ActionButton isDisabled={deleting} className="gap-2 text-loss" onPress={confirmDelete}>
            Delete
          </ActionButton>
        </div>
      </Dialog>
      <Toast
        key={snackbar.message}
        open={snackbar.open}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        duration={isSyncing && snackbar.severity === 'info' ? null : 6000}
      >
        <Notice severity={snackbar.severity} onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}>
          {snackbar.message}
        </Notice>
      </Toast>
      {/* Upload Preview Modal */}
      {isPreviewOpen && (
        <UploadPreviewModal
          isOpen={isPreviewOpen}
          onClose={handleClosePreview}
          onConfirm={handleConfirmImport}
          trades={validatedTrades}
          error={importError}
          isLoading={isGlobalImporting || uploadStatus === 'uploading'}
          validationResults={symbolValidation}
          existingHoldings={existingHoldings}
        />
      )}
    </div>
  );
}

function renderHeader(viewMode: 'default' | 'daily') {
  return (
    <tr>
      <th style={{ width: 44 }}></th>
      <th style={{ width: viewMode === 'default' ? '15%' : '30%' }}>Date</th>
      {viewMode === 'default' ? (
        <>
          <th>Symbol</th>
          <th align="center" style={{ width: '10%' }}>
            Type
          </th>
          <th align="right" style={{ width: '11%' }}>
            Total Qty
          </th>
          <th align="right" style={{ width: '13%' }}>
            Avg Price
          </th>
          <th align="right" style={{ width: '16%' }}>
            Total Amount
          </th>
          <th align="center" style={{ width: 116 }}>
            Actions
          </th>
        </>
      ) : (
        <>
          <th align="center">Transactions</th>
          <th align="right">Net Cashflow</th>
        </>
      )}
    </tr>
  );
}
export function TradesPending() {
  return <PendingTable header={renderHeader('default')} className="min-h-0 flex-1" />;
}
