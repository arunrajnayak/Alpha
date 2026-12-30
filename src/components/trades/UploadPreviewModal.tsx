'use client';

import * as React from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';


import { format } from 'date-fns';
import { useMemo, useState } from 'react';
import type { ParsedTrade, Discrepancy, TradeSummary } from '@/lib/tradeValidation';
import { detectDiscrepancies, generateSummary } from '@/lib/tradeValidation';
import { type SymbolValidationResult, validateSymbols } from '@/app/actions';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faClipboardList, 
  faCalendarDays,
  faChartBar, 
  faFlagCheckered, 
  faArrowTrendUp, 
  faArrowTrendDown,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons';

interface UploadPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (filteredTrades: ParsedTrade[], symbolMappings?: Record<string, string>) => void;
  trades: ParsedTrade[];
  discrepancies: Discrepancy[];
  summary: TradeSummary;
  isLoading?: boolean;
  validationResults?: SymbolValidationResult[];
  existingHoldings?: Record<string, number>;
}

// Grouped Trade Interface
interface GroupedTrade {
    id: string; // Composite ID
    date: Date; // Keep as Date object for sorting
    symbol: string;
    type: string;
    quantity: number;
    avgPrice: number;
    totalAmount: number;
    trades: { originalIndex: number; data: ParsedTrade }[];
}

export default function UploadPreviewModal({
  isOpen,
  onClose,
  onConfirm,
  trades: initialTrades,
  // discrepancies: initialDiscrepancies, // Unused
  // summary: initialSummary, // Unused
  isLoading = false,
  validationResults = [],
  existingHoldings = {}
}: UploadPreviewModalProps) {
  
  /* State for Symbol Renaming */
  const [symbolMappings, setSymbolMappings] = useState<Record<string, string>>({});
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [symbolToRename, setSymbolToRename] = useState<{ old: string, new: string } | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [excludedIndices, setExcludedIndices] = useState<Set<number>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  
  // Helper to get effective symbol
  const getEffectiveSymbol = React.useCallback((symbol: string) => {
    return symbolMappings[symbol] || symbol;
  }, [symbolMappings]);

  // Grouping Logic
  const groupedTrades = useMemo(() => {
    const groups = new Map<string, GroupedTrade>();

    initialTrades.forEach((trade, index) => {
        // Apply symbol rename
        const effectiveSymbol = getEffectiveSymbol(trade.symbol);
        
        // Key: Date string + Symbol + Type
        try {
            const dateStr = format(new Date(trade.date), 'yyyy-MM-dd');
            const key = `${dateStr}-${effectiveSymbol}-${trade.type}`;

            if (!groups.has(key)) {
                groups.set(key, {
                    id: key,
                    date: new Date(trade.date),
                    symbol: effectiveSymbol,
                    type: trade.type,
                    quantity: 0,
                    avgPrice: 0,
                    totalAmount: 0,
                    trades: []
                });
            }

            const group = groups.get(key)!;
            // Store modified trade data if needed, but here we just group
            // We pass originalIndex so we can toggle exclusion on the original array
            group.trades.push({ originalIndex: index, data: { ...trade, symbol: effectiveSymbol } });
            group.quantity += trade.quantity;
            group.totalAmount += (trade.quantity * trade.price);
        } catch (e) {
            console.error("Error grouping trade:", trade, e);
        }
    });

    const result: GroupedTrade[] = [];
    for (const g of groups.values()) {
        g.avgPrice = g.quantity > 0 ? g.totalAmount / g.quantity : 0;
        result.push(g);
    }

    // Sort by date ascending (oldest first)
    return result.sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [initialTrades, getEffectiveSymbol]);

  // Computed: Active Trades (not excluded) with renames applied
  const activeTrades = useMemo(() => {
    return initialTrades
        .filter((_, idx) => !excludedIndices.has(idx))
        .map(t => ({ ...t, symbol: getEffectiveSymbol(t.symbol) }));
  }, [initialTrades, excludedIndices, getEffectiveSymbol]);

  // Computed: Re-run validation specific to active trades
  const { summary, discrepancies } = useMemo(() => {
    if (activeTrades.length === 0) {
       return {
         summary: { totalBuys: 0, totalSells: 0, totalExits: 0, uniqueSymbols: [], dateRange: null, totalValue: 0 },
         discrepancies: []
       };
    }
    return {
      summary: generateSummary(activeTrades),
      discrepancies: detectDiscrepancies(activeTrades, existingHoldings)
    };
  }, [activeTrades, existingHoldings]);

  const hasDiscrepancies = discrepancies.length > 0;
  const excludedCount = excludedIndices.size;

  // Filter invalid symbols, but remove those that have been renamed
  const invalidSymbols = useMemo(() => {
     return validationResults.filter(r => !r.isValid && !symbolMappings[r.symbol]);
  }, [validationResults, symbolMappings]);

  // Toggle single trade
  const toggleTrade = (idx: number) => {
    const next = new Set(excludedIndices);
    if (next.has(idx)) {
      next.delete(idx);
    } else {
      next.add(idx);
    }
    setExcludedIndices(next);
  };

  // Toggle entire group
  const toggleGroup = (group: GroupedTrade) => {
      const allIndices = group.trades.map(t => t.originalIndex);
      const allExcluded = allIndices.every(idx => excludedIndices.has(idx));
      
      const next = new Set(excludedIndices);
      if (allExcluded) {
          // Include all
          allIndices.forEach(idx => next.delete(idx));
      } else {
          // Exclude all
          allIndices.forEach(idx => next.add(idx));
      }
      setExcludedIndices(next);
  };

  const toggleExpandGroup = (groupId: string) => {
      const next = new Set(expandedGroups);
      if (next.has(groupId)) {
          next.delete(groupId);
      } else {
          next.add(groupId);
      }
      setExpandedGroups(next);
  };

  const handleConfirm = () => {
    // Pass symbol mappings so they can be recorded as corporate actions
    const mappingsToRecord = Object.keys(symbolMappings).length > 0 ? symbolMappings : undefined;
    onConfirm(activeTrades, mappingsToRecord);
  };

  const handleOpenRename = (oldSymbol: string) => {
      setSymbolToRename({ old: oldSymbol, new: oldSymbol });
      setValidationError(null);
      setRenameDialogOpen(true);
  };

  const handleSaveRename = async () => {
      if (!symbolToRename?.new) {
          return;
      }

      setIsValidating(true);
      setValidationError(null);

      try {
          const results = await validateSymbols([symbolToRename.new]);
          if (results[0]?.isValid) {
              setSymbolMappings(prev => ({
                  ...prev,
                  [symbolToRename.old]: symbolToRename.new.toUpperCase()
              }));
              setRenameDialogOpen(false);
              setSymbolToRename(null);
          } else {
              setValidationError(`Symbol "${symbolToRename.new}" not found on Yahoo Finance (NSE).`);
          }
      } catch (error) {
          console.error("Validation error:", error);
          setValidationError("Failed to validate symbol. Please try again.");
      } finally {
          setIsValidating(false);
      }
  };

  const formatDate = (dateInput: string | Date) => {
    try {
      return format(new Date(dateInput), 'dd MMM yyyy');
    } catch {
      return String(dateInput);
    }
  };

  return (
      <>
          <Dialog 
            open={isOpen} 
            onClose={onClose}
            maxWidth="lg"
            fullWidth
            slotProps={{
                paper: {
                  className: "glass-card",
                  sx: { 
                    backgroundImage: 'none',
                    backgroundColor: 'color-mix(in srgb, var(--popover) 95%, transparent)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid var(--glass-edge)',
                    borderRadius: '1rem',
                    minHeight: '80vh',
                    maxHeight: '90vh'
                  }
                }
            }}
          >
            <DialogTitle sx={{ borderBottom: '1px solid var(--border)', px: 3, py: 2 }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <FontAwesomeIcon icon={faClipboardList} className="text-primary-text text-2xl" />
                  <span className="gradient-text font-bold text-2xl">
                    Review Tradebook
                  </span>
                </div>
                {excludedCount > 0 && (
                  <div className="px-3 py-1 bg-notice/10 border border-notice/20 rounded-full text-xs text-notice-text font-medium">
                    {excludedCount} trades excluded
                  </div>
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-1 font-normal">
                Verify trades match your records. Uncheck rows to exclude from import.
              </p>
            </DialogTitle>
            
            <DialogContent sx={{ p: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              
              <div className="flex-1 overflow-y-auto scroll-fade-y scroll-fade-[20px] scroll-smooth p-6 space-y-6">
                  
                  {/* === STATS & DATE ROW === */}
                  <div className="flex flex-col xl:flex-row gap-3">
                      {/* Date Range Card */}
                      {summary.dateRange && (
                          <div className="p-3 rounded-xl bg-glass-fill border border-border flex flex-col justify-center min-w-[300px]">
                              <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                                      <FontAwesomeIcon icon={faCalendarDays} className="text-primary-text" />
                                  </div>
                                  <div>
                                      <p className="text-muted-foreground text-[10px] font-bold uppercase tracking-wider mb-0.5">Trading Period</p>
                                      <div className="flex items-center gap-2">
                                          <span className="text-foreground font-mono font-medium text-sm">{formatDate(summary.dateRange.from)}</span>
                                          <span className="text-dim text-xs">→</span>
                                          <span className="text-foreground font-mono font-medium text-sm">{formatDate(summary.dateRange.to)}</span>
                                      </div>
                                  </div>
                              </div>
                          </div>
                      )}

                      {/* Stats Grid */}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
                          <StatCard 
                              label="Total Count" 
                              value={activeTrades.length.toLocaleString()} 
                              icon={faChartBar}
                          />
                          <StatCard 
                              label="Exits" 
                              value={summary.totalExits.toLocaleString()} 
                              icon={faFlagCheckered}
                              color="blue"
                          />
                          <StatCard 
                              label="Buy Orders" 
                              value={summary.totalBuys.toLocaleString()} 
                              icon={faArrowTrendUp}
                              color="emerald"
                          />
                          <StatCard 
                              label="Sell Orders" 
                              value={summary.totalSells.toLocaleString()} 
                              icon={faArrowTrendDown}
                              color="red"
                          />
                      </div>
                  </div>

                  {/* === SYMBOL VALIDATION ISSUES === */}
                  {invalidSymbols.length > 0 && (
                       <div className="space-y-3">
                          <div className="p-3 rounded-lg bg-caution/10 border border-caution/20 flex items-start gap-3">
                              <FontAwesomeIcon icon={faTriangleExclamation} className="text-caution-text text-xl mt-0.5" />
                              <div>
                                  <h4 className="text-caution-text font-bold mb-1">Unknown Symbols Detected</h4>
                                  <p className="text-sm text-subtle">
                                      The following symbols could not be validated against Exchange Data. 
                                      They might be <strong>delisted, renamed, or have a different ticker</strong>.
                                  </p>
                              </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                              {invalidSymbols.map((r, idx) => (
                                  <div key={idx} className="px-4 py-3 rounded-md bg-glass-fill border border-border flex items-center justify-between">
                                      <span className="font-bold text-foreground">{r.symbol}</span>
                                      <Button 
                                          size="small" 
                                          variant="outlined" 
                                          color="warning"
                                          onClick={() => handleOpenRename(r.symbol)}
                                          sx={{ 
                                              textTransform: 'none', 
                                              fontSize: '0.75rem', 
                                              py: 0.5,
                                              borderColor: 'color-mix(in srgb, var(--caution-text) 50%, transparent)',
                                              color: 'var(--caution-text)',
                                              '&:hover': {
                                                  borderColor: 'var(--caution-text)',
                                                  backgroundColor: 'color-mix(in srgb, var(--caution-text) 10%, transparent)'
                                              }
                                          }}
                                      >
                                          Rename Symbol
                                      </Button>
                                  </div>
                              ))}
                          </div>
                       </div>
                  )}

                  {/* === DISCREPANCIES === */}
                  {hasDiscrepancies && (
                       <div className="space-y-3">
                          <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 flex items-start gap-3">
                              <FontAwesomeIcon icon={faTriangleExclamation} className="text-loss text-xl mt-0.5" />
                              <div>
                                  <h4 className="text-loss font-bold mb-1">Potential Issues Found</h4>
                                  <p className="text-sm text-subtle">
                                      The following symbols have <strong>sell trades exceeding buy trades</strong>.
                                      Check the box to exclude specific trades if needed.
                                  </p>
                              </div>
                          </div>
                          <div className="grid gap-2">
                              {discrepancies.map((d, idx) => (
                                  <div key={idx} className="px-4 py-3 rounded-md bg-glass-fill border border-border flex items-center justify-between">
                                      <span className="font-bold text-foreground">{d.symbol}</span>
                                      <div className="text-right">
                                          <span className="text-xs text-muted-foreground block">Ending Balance</span>
                                          <span className="text-loss font-mono font-bold">{d.endingQty.toFixed(2)}</span>
                                      </div>
                                  </div>
                              ))}
                          </div>
                       </div>
                  )}

                  {/* === TRADES TABLE === */}
                  <div className="rounded-xl border border-border overflow-hidden bg-background/50">
                      <table className="w-full text-left border-collapse">
                          <thead className="bg-glass-fill">
                          <tr>
                              <th className="p-3 w-10"></th>
                              <th className="p-3 w-10 text-center">
                                  <span className="sr-only">Select</span>
                              </th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Symbol</th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Type</th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Qty</th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Avg Price</th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Total</th>
                              <th className="p-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-center">Count</th>
                          </tr>
                          </thead>
                          <tbody className="divide-y divide-border-subtle">
                          {groupedTrades.map((group) => {
                              const allIndices = group.trades.map(t => t.originalIndex);
                              const isFullyExcluded = allIndices.every(idx => excludedIndices.has(idx));
                              const isPartiallyExcluded = !isFullyExcluded && allIndices.some(idx => excludedIndices.has(idx));
                              const isExpanded = expandedGroups.has(group.id);
                              const hasMultiple = group.trades.length > 1;

                              const rowOpacity = isFullyExcluded ? 'opacity-50 grayscale' : 'opacity-100';

                              return (
                              <React.Fragment key={group.id}>
                                  <tr 
                                      className={`transition-colors hover:bg-highlight/[0.02] cursor-pointer ${rowOpacity}`}
                                      onClick={() => hasMultiple && toggleExpandGroup(group.id)}
                                  >
                                      <td className="p-2 text-center">
                                          {hasMultiple && (
                                              <IconButton size="small" onClick={(e) => { e.stopPropagation(); toggleExpandGroup(group.id); }}>
                                                  {isExpanded ? <KeyboardArrowUpIcon sx={{ color: 'gray', fontSize: 16 }} /> : <KeyboardArrowDownIcon sx={{ color: 'gray', fontSize: 16 }} />}
                                              </IconButton>
                                          )}
                                      </td>
                                      <td className="p-2 text-center" onClick={(e) => e.stopPropagation()}>
                                          <Checkbox 
                                              checked={!isFullyExcluded}
                                              indeterminate={isPartiallyExcluded}
                                              onChange={() => toggleGroup(group)}
                                              size="small"
                                              sx={{
                                                  color: 'var(--dim)',
                                                  '&.Mui-checked': { color: group.type === 'BUY' ? 'var(--success)' : 'var(--destructive)' },
                                                  '&.MuiCheckbox-indeterminate': { color: 'var(--warning-text)' },
                                                  p: 0.5
                                              }}
                                          />
                                      </td>
                                      <td className="p-3 text-sm text-subtle font-mono">{formatDate(group.date)}</td>
                                      <td className="p-3 text-sm font-medium text-foreground">
                                          {group.symbol}
                                          {symbolMappings[initialTrades[group.trades[0].originalIndex].symbol] && (
                                              <span className="ml-2 text-[10px] text-primary-text bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                                                 RENAMED
                                              </span>
                                          )}
                                          {validationResults.find(r => r.symbol === group.symbol && r.originalSymbol && r.originalSymbol !== group.symbol) && (
                                               <span className="ml-2 text-[10px] text-gain bg-success/10 px-1.5 py-0.5 rounded border border-success/20">
                                                  AUTO-RESOLVED
                                               </span>
                                          )}
                                      </td>
                                      <td className="p-3">
                                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${
                                              group.type === 'BUY' 
                                              ? 'bg-success/10 text-gain border-success/20'
                                              : 'bg-destructive/10 text-loss border-destructive/20'
                                          }`}>
                                              {group.type}
                                          </span>
                                      </td>
                                      <td className="p-3 text-sm text-subtle text-right font-mono">{group.quantity.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td>
                                      <td className="p-3 text-sm text-subtle text-right font-mono">₹{group.avgPrice.toFixed(2)}</td>
                                      <td className="p-3 text-sm text-muted-foreground text-right font-mono">₹{group.totalAmount.toFixed(0)}</td>
                                      <td className="p-3 text-xs text-dim text-center">{group.trades.length}</td>
                                  </tr>
                                  
                                  {/* Expanded Row */}
                                  <tr className={isExpanded ? '' : 'hidden'}>
                                      <td colSpan={9} className="p-0 bg-overlay/20">
                                          <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                                              <div className="pl-12 pr-4 py-2 border-b border-border-subtle">
                                                  <table className="w-full text-xs">
                                                      <thead>
                                                          <tr className="text-dim border-b border-border-subtle">
                                                              <th className="p-2 w-8"></th>
                                                              <th className="p-2 text-left">Internal ID</th>
                                                              <th className="p-2 text-right">Qty</th>
                                                              <th className="p-2 text-right">Price</th>
                                                              <th className="p-2 text-right">Total</th>
                                                          </tr>
                                                      </thead>
                                                      <tbody>
                                                          {group.trades.map((t, i) => (
                                                              <tr key={i} className="text-muted-foreground hover:text-foreground">
                                                                  <td className="p-2">
                                                                      <Checkbox 
                                                                          checked={!excludedIndices.has(t.originalIndex)}
                                                                          onChange={() => toggleTrade(t.originalIndex)}
                                                                          size="small"
                                                                          sx={{ color: 'var(--disabled)', '&.Mui-checked': { color: 'var(--dim)' }, p: 0 }}
                                                                      />
                                                                  </td>
                                                                  <td className="p-2">Transaction #{i+1}</td>
                                                                  <td className="p-2 text-right font-mono">{t.data.quantity.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td>
                                                                  <td className="p-2 text-right font-mono">₹{t.data.price.toFixed(2)}</td>
                                                                  <td className="p-2 text-right font-mono">₹{(t.data.quantity * t.data.price).toFixed(2)}</td>
                                                              </tr>
                                                          ))}
                                                      </tbody>
                                                  </table>
                                              </div>
                                          </Collapse>
                                      </td>
                                  </tr>
                              </React.Fragment>
                              );
                          })}
                          </tbody>
                      </table>
                  </div>

              </div>
            </DialogContent>
            
            <DialogActions sx={{ borderTop: '1px solid var(--border)', px: 3, py: 2, justifyContent: 'space-between', bgcolor: 'color-mix(in srgb, var(--background) 50%, transparent)' }}>
                <div className="text-xs text-dim hidden lg:block">
                  {activeTrades.length} records ready to process {excludedCount > 0 && <span className="text-notice">({excludedCount} excluded)</span>}
                </div>
                <div className="flex gap-3">
                  <Button 
                    variant="text" 
                    onClick={onClose}
                    disabled={isLoading}
                    sx={{ color: 'var(--muted-foreground)', '&:hover': { color: 'var(--highlight)', backgroundColor: 'var(--glass-fill)' } }}
                  >
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleConfirm}
                    loading={isLoading}
                    variant="contained"
                    className={`font-semibold shadow-lg px-6 ${
                      hasDiscrepancies 
                        ? 'bg-gradient-to-r from-caution-strong to-destructive-strong hover:shadow-caution/25 shadow-caution-deep/20'
                        : 'btn-gradient hover:shadow-primary/25'
                    }`}
                    sx={{
                      background: hasDiscrepancies ? 'linear-gradient(to right, var(--caution-strong), var(--destructive-strong))' : undefined,
                      ...( !hasDiscrepancies && { background: 'linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-mid) 100%)' } ),
                    }}
                  >
                    {hasDiscrepancies ? 'Confirm Import (With Warnings)' : `Confirm Import (${activeTrades.length})`}
                  </Button>
                </div>
            </DialogActions>
          </Dialog>
          {/* Rename Dialog */}
          <Dialog 
              open={renameDialogOpen} 
              onClose={() => !isValidating && setRenameDialogOpen(false)}
              maxWidth="xs"
              fullWidth
              slotProps={{
                  paper: {
                    className: "glass-card",
                    sx: { 
                      backgroundImage: 'none',
                      backgroundColor: 'color-mix(in srgb, var(--popover) 95%, transparent)',
                      border: '1px solid var(--glass-edge)',
                      borderRadius: '1rem',
                    }
                  }
              }}
          >
              <DialogTitle sx={{ color: 'var(--highlight)' }}>Rename Symbol</DialogTitle>
              <DialogContent>
                  <div className="pt-2 text-foreground">
                      <p className="text-sm text-muted-foreground mb-3">
                          Rename <strong>{symbolToRename?.old}</strong> to a valid NSE ticker symbol. 
                          This will update all trades for this symbol.
                      </p>
                      <div className="flex flex-col gap-2">
                          <label className="text-xs text-dim uppercase font-bold">New Ticker Symbol</label>
                          <input 
                              type="text" 
                              value={symbolToRename?.new || ''}
                              onChange={(e) => {
                                  setSymbolToRename(prev => prev ? ({ ...prev, new: e.target.value.toUpperCase() }) : null);
                                  setValidationError(null);
                              }}
                              disabled={isValidating}
                              className="w-full bg-overlay/20 border border-border rounded-lg px-4 py-2 text-foreground font-mono placeholder-disabled focus:outline-none focus:border-primary disabled:opacity-50"
                              placeholder="e.g. ZOMATO"
                              autoFocus
                          />
                          {validationError && (
                              <p className="text-xs text-loss mt-1 flex items-center gap-1">
                                  <FontAwesomeIcon icon={faTriangleExclamation} className="text-sm" /> {validationError}
                              </p>
                          )}
                      </div>
                  </div>
              </DialogContent>
              <DialogActions sx={{ p: 3 }}>
                  <Button onClick={() => setRenameDialogOpen(false)} sx={{ color: 'gray' }} disabled={isValidating}>Cancel</Button>
                  <Button 
                      variant="contained" 
                      onClick={handleSaveRename} 
                      loading={isValidating}
                      disabled={!symbolToRename?.new}
                  >
                      Update Symbol
                  </Button>
              </DialogActions>
          </Dialog>
      </>
  );
}

function StatCard({ 
  label, 
  value, 
  icon,
  color,
}: { 
  label: string; 
  value: string; 
  icon: typeof faChartBar;
  color?: 'emerald' | 'red' | 'blue';
}) {
  const colorClasses = {
    emerald: 'text-gain',
    red: 'text-loss',
    blue: 'text-primary-text',
    default: 'text-foreground'
  };
  
  const iconColorClasses = {
    emerald: 'text-gain',
    red: 'text-loss',
    blue: 'text-primary-text',
    default: 'text-muted-foreground'
  };
  
  return (
    <div className="p-3 rounded-xl border bg-glass-fill border-border flex flex-col justify-between h-full">
      <div className="flex justify-between items-start mb-1">
        <FontAwesomeIcon icon={icon} className={`text-lg ${iconColorClasses[color || 'default']}`} />
        <span className={`text-xl font-bold tracking-tight ${colorClasses[color || 'default']}`}>{value}</span>
      </div>
      <p className="text-[10px] text-dim font-bold uppercase tracking-wider">{label}</p>
    </div>
  );
}
