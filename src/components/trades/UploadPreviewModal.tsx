'use client';

import CountBadge from '@/components/ui/CountBadge';
import * as React from 'react';
import { Button, Checkbox, Spinner } from '@heroui/react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AlphaModal } from '@/components/ui/AlphaModal';


import { format } from 'date-fns';
import { useMemo, useState } from 'react';
import type { ParsedTrade, Discrepancy, TradeSummary } from '@/lib/tradeValidation';
import { detectDiscrepancies, generateSummary } from '@/lib/tradeValidation';
import { type SymbolValidationResult, validateSymbols } from '@/app/actions';

import type { LucideIcon } from 'lucide-react';
import {
  CalendarDays,
  ChartBar,
  ClipboardList,
  Flag,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';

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
          <AlphaModal
            open={isOpen}
            onClose={onClose}
            size="lg"
            maxWidthClass="max-w-6xl"
            className="min-h-[80vh] max-h-[90vh]"
            bodyClassName="p-0 flex flex-col overflow-hidden"
            title={
              <div>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <ClipboardList className="text-primary-text size-5" aria-hidden />
                    <span className="gradient-text font-bold text-xl">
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
              </div>
            }
            footerClassName="justify-between bg-background/50"
            footer={
              <>
                <div className="text-xs text-dim hidden lg:block">
                  {activeTrades.length} records ready to process {excludedCount > 0 && <span className="text-notice"><CountBadge>{excludedCount} excluded</CountBadge></span>}
                </div>
                <div className="flex gap-2 ml-auto">
                  <Button variant="ghost" onPress={onClose} isDisabled={isLoading}>
                    Cancel
                  </Button>
                  <Button
                    onPress={handleConfirm}
                    isDisabled={isLoading}
                    variant="primary"
                    className={`font-semibold shadow-lg px-5 ${
                      hasDiscrepancies
                        ? 'bg-gradient-to-r from-caution-strong to-destructive-strong'
                        : 'btn-gradient'
                    }`}
                  >
                    {isLoading && <Spinner size="sm" color="current" />}
                    {hasDiscrepancies ? 'Confirm Import (With Warnings)' : <>Confirm Import <CountBadge>{activeTrades.length}</CountBadge></>}
                  </Button>
                </div>
              </>
            }
          >
              <div className="flex-1 overflow-y-auto scroll-fade-y scroll-fade-[20px] scroll-smooth p-6 space-y-6">
                  
                  {/* === STATS & DATE ROW === */}
                  <div className="flex flex-col xl:flex-row gap-2 md:gap-3">
                      {/* Date Range Card */}
                      {summary.dateRange && (
                          <div className="p-3 rounded-xl bg-glass-fill border border-border flex flex-col justify-center min-w-[300px]">
                              <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                                      <CalendarDays className="text-primary-text size-4" aria-hidden />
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
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 md:gap-3 flex-1">
                          <StatCard 
                              label="Total Count" 
                              value={activeTrades.length.toLocaleString()} 
                              icon={ChartBar}
                          />
                          <StatCard 
                              label="Exits" 
                              value={summary.totalExits.toLocaleString()} 
                              icon={Flag}
                              color="blue"
                          />
                          <StatCard 
                              label="Buy Orders" 
                              value={summary.totalBuys.toLocaleString()} 
                              icon={TrendingUp}
                              color="emerald"
                          />
                          <StatCard 
                              label="Sell Orders" 
                              value={summary.totalSells.toLocaleString()} 
                              icon={TrendingDown}
                              color="red"
                          />
                      </div>
                  </div>

                  {/* === SYMBOL VALIDATION ISSUES === */}
                  {invalidSymbols.length > 0 && (
                       <div className="space-y-3">
                          <div className="p-3 rounded-lg bg-caution/10 border border-caution/20 flex items-start gap-3">
                              <TriangleAlert className="text-caution-text size-5 mt-0.5 shrink-0" aria-hidden />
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
                                          size="sm"
                                          variant="outline"
                                          onPress={() => handleOpenRename(r.symbol)}
                                          className="text-xs border-caution-text/50 text-caution-text hover:border-caution-text hover:bg-caution-text/10"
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
                              <TriangleAlert className="text-loss size-5 mt-0.5 shrink-0" aria-hidden />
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
                                              <Button
                                                  isIconOnly
                                                  size="sm"
                                                  variant="ghost"
                                                  aria-label={isExpanded ? 'Collapse group' : 'Expand group'}
                                                  onPress={() => toggleExpandGroup(group.id)}
                                                  className="min-h-7 min-w-7 text-muted-foreground"
                                              >
                                                  {isExpanded ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
                                              </Button>
                                          )}
                                      </td>
                                      <td className="p-2 text-center" onClick={(e) => e.stopPropagation()}>
                                          <Checkbox
                                              isSelected={!isFullyExcluded}
                                              isIndeterminate={isPartiallyExcluded}
                                              onChange={() => toggleGroup(group)}
                                              aria-label={`Include ${group.symbol} ${group.type}`}
                                          >
                                              <Checkbox.Content>
                                                  <Checkbox.Control>
                                                      <Checkbox.Indicator />
                                                  </Checkbox.Control>
                                              </Checkbox.Content>
                                          </Checkbox>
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
                                  <AnimatePresence initial={false}>
                                  {isExpanded && (
                                  <tr>
                                      <td colSpan={9} className="p-0 bg-overlay/20">
                                          <motion.div
                                              initial={{ height: 0, opacity: 0 }}
                                              animate={{ height: 'auto', opacity: 1 }}
                                              exit={{ height: 0, opacity: 0 }}
                                              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                              className="overflow-hidden"
                                          >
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
                                                                          isSelected={!excludedIndices.has(t.originalIndex)}
                                                                          onChange={() => toggleTrade(t.originalIndex)}
                                                                          aria-label={`Include transaction ${i + 1}`}
                                                                      >
                                                                          <Checkbox.Content>
                                                                              <Checkbox.Control>
                                                                                  <Checkbox.Indicator />
                                                                              </Checkbox.Control>
                                                                          </Checkbox.Content>
                                                                      </Checkbox>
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
                                          </motion.div>
                                      </td>
                                  </tr>
                                  )}
                                  </AnimatePresence>
                              </React.Fragment>
                              );
                          })}
                          </tbody>
                      </table>
                  </div>

              </div>
          </AlphaModal>
          {/* Rename Dialog */}
          <AlphaModal
              open={renameDialogOpen}
              onClose={() => !isValidating && setRenameDialogOpen(false)}
              disableBackdropClose={isValidating}
              disableEscape={isValidating}
              size="xs"
              maxWidthClass="max-w-sm"
              title="Rename Symbol"
              footer={
                <>
                  <Button variant="ghost" onPress={() => setRenameDialogOpen(false)} isDisabled={isValidating}>Cancel</Button>
                  <Button
                      variant="primary"
                      onPress={() => void handleSaveRename()}
                      isDisabled={isValidating || !symbolToRename?.new}
                  >
                      {isValidating && <Spinner size="sm" color="current" />}
                      Update Symbol
                  </Button>
                </>
              }
          >
              <div className="pt-1 text-foreground">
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
                          className="w-full bg-overlay/20 border border-border rounded-lg px-4 py-2 text-foreground font-mono placeholder-disabled focus:border-primary disabled:opacity-50"
                          placeholder="e.g. ZOMATO"
                          autoFocus
                      />
                      {validationError && (
                          <p className="text-xs text-loss mt-1 flex items-center gap-1">
                              <TriangleAlert className="text-sm size-3.5" aria-hidden /> {validationError}
                          </p>
                      )}
                  </div>
              </div>
          </AlphaModal>
      </>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  color,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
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
        <Icon className={`size-[18px] ${iconColorClasses[color || 'default']}`} aria-hidden />
        <span className={`text-xl font-bold tracking-tight ${colorClasses[color || 'default']}`}>{value}</span>
      </div>
      <p className="text-[10px] text-dim font-bold uppercase tracking-wider">{label}</p>
    </div>
  );
}
