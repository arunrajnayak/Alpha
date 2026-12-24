'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useSpring, useMotionValue } from 'framer-motion';
import Dialog from '@mui/material/Dialog';
import Slide from '@mui/material/Slide';
import { TransitionProps } from '@mui/material/transitions';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import React, { forwardRef } from 'react';
import IconButton from '@mui/material/IconButton';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import InputAdornment from '@mui/material/InputAdornment';
import CircularProgress from '@mui/material/CircularProgress';
import Autocomplete from '@mui/material/Autocomplete';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import { styled } from '@mui/material/styles';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faScaleBalanced, 
  faLock, 
  faLockOpen, 
  faTrash, 
  faRotateLeft,
  faPlus,
  faMinus,
  faXmark,
  faCopy,
  faFloppyDisk,
  faArrowRight
} from '@fortawesome/free-solid-svg-icons';
import { formatCurrency, formatNumber } from '@/lib/format';
import { searchStocks, getStockPrice, StockSearchResult } from '@/app/actions/stocks';
import { logger } from '@/lib/logger';
import RebalancePreview from './rebalance/RebalancePreview';
import RebalanceStepper from './rebalance/RebalanceStepper';
import RebalanceRefineStep from './rebalance/RebalanceRefineStep';
import type { RebalanceOrderItem } from '@/lib/types';

const rebalanceLogger = logger.scope('Rebalance');
import {
  RebalanceState,
  RebalanceInputHolding,
  initializeRebalanceState,
  recalculateOnWeightChange,
  recalculateOnQtyChange,
  recalculateOnCashflowChange,
  applyEquiweight,
  addStock,
  removeStock,
  toggleLock,
  resetToOriginal,
  calculateSummary,
  setDiffThreshold,
} from '@/lib/rebalance';

interface RebalanceModalProps {
  open: boolean;
  onClose: () => void;
  currentHoldings: RebalanceInputHolding[];
  totalEquity: number;
  availableCash?: number;
  onResetToLive?: () => { holdings: RebalanceInputHolding[]; totalEquity: number } | null;
}

const REBALANCE_STORAGE_KEY = 'rebalance-draft-v1';

const buildHoldingsSignature = (holdings: RebalanceInputHolding[]) =>
  holdings.map(h => h.symbol).sort().join('|');

// Styled Components
const StyledHeaderCell = styled(TableCell)(() => ({
  backgroundColor: 'var(--card-alt)',
  color: 'var(--muted-foreground)',
  fontWeight: 600,
  fontSize: '0.7rem',
  textTransform: 'uppercase',
  borderBottom: '1px solid var(--border)',
  padding: '8px 12px',
}));

const StyledCell = styled(TableCell)(() => ({
  borderBottom: '1px solid var(--border-subtle)',
  color: 'var(--subtle)',
  padding: '8px 12px',
}));

const StyledTableRow = styled(TableRow)(() => ({
  '&:hover': {
    backgroundColor: 'color-mix(in srgb, var(--highlight) 2%, transparent)',
  },
}));

// Helper logic for hiding spinners
const hideSpinners = {
  '& input[type=number]': {
      MozAppearance: 'textfield',
  },
  '& input[type=number]::-webkit-outer-spin-button': {
      WebkitAppearance: 'none',
      margin: 0,
  },
  '& input[type=number]::-webkit-inner-spin-button': {
      WebkitAppearance: 'none',
      margin: 0,
  },
};

// Component for buffered input
interface BufferedNumberInputProps {
  value: number;
  onChange: (val: string) => void;
  disabled?: boolean;
  step?: number;
  min?: number;
  max?: number;
  width?: number | string;
  height?: number | string;
  endAdornment?: React.ReactNode;
  startAdornment?: React.ReactNode;
  decimalPlaces?: number;
}

const BufferedNumberInput = ({ 
  value, 
  onChange, 
  disabled, 
  step = 0.01, 
  min = 0, 
  max = 100,
  width = 90,
  height,
  endAdornment = <span className="text-dim text-xs">%</span>,
  startAdornment,
  decimalPlaces = 2,
  fontSize = '0.9rem'
}: BufferedNumberInputProps & { fontSize?: number | string }) => {
    const [draft, setDraft] = useState<string | null>(null);
    const localValue = draft ?? parseFloat(value.toFixed(decimalPlaces)).toString();

    const handleBlur = () => {
        onChange(localValue);
        setDraft(null);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            (e.currentTarget as HTMLInputElement).blur();
        }
    };

    return (
      <TextField
        type="number"
        size="small"
        value={localValue}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        sx={{ 
        width: width,
        ...hideSpinners,
        '& .MuiInputBase-root': {
            height: height, // Apply height to root to ensure input fills it
            pl: startAdornment ? 0 : 1 // Remove left padding if startAdornment exists
        },
        '& .MuiInputBase-input': { 
            textAlign: 'center', 
            color: disabled ? 'var(--dim)' : 'var(--highlight)',
            py: 0.8,
            height: height ? 'auto' : undefined, // Let flex handle it if height is set on root
            fontWeight: 600,
            fontSize: fontSize
        },
        '& .MuiOutlinedInput-notchedOutline': { 
            borderColor: disabled ? 'var(--border-subtle)' : 'var(--input)'
        },
            '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: 'color-mix(in srgb, var(--highlight) 30%, transparent)'
        }
        }}
        slotProps={{
          input: {
          startAdornment: startAdornment ? <InputAdornment position="start" sx={{ mr: 0 }}>{startAdornment}</InputAdornment> : undefined,
          endAdornment: endAdornment ? <InputAdornment position="end">{endAdornment}</InputAdornment> : undefined,
          },

          htmlInput: { min, max, step }
        }} />
    );
};

const AnimatedNumber = ({ 
  value, 
  format = (v) => v.toFixed(2),
  className 
}: { 
  value: number; 
  format?: (v: number) => string;
  className?: string;
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const motionValue = useMotionValue(value);
  const springValue = useSpring(motionValue, { damping: 30, stiffness: 200 });

  useEffect(() => {
    motionValue.set(value);
  }, [value, motionValue]);

  useEffect(() => {
    const unsubscribe = springValue.on("change", (latest) => {
      if (ref.current) {
        ref.current.textContent = format(latest);
      }
    });
    return () => unsubscribe();
  }, [springValue, format]);

  return <span ref={ref} className={className}>{format(value)}</span>;
};

const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & {
    children: React.ReactElement;
  },
  ref: React.Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});


export default function RebalanceModal({
  open,
  onClose,
  currentHoldings,
  totalEquity,
  availableCash,
  onResetToLive,
}: RebalanceModalProps) {
  // The modal mounts on demand. Restore a matching saved plan before the first render.
  const holdingsSignature = useMemo(() => buildHoldingsSignature(currentHoldings), [currentHoldings]);
  const [state, setState] = useState<RebalanceState>(() => {
    try {
      const raw = typeof window !== 'undefined' && localStorage.getItem(REBALANCE_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { signature?: string; state?: RebalanceState };
        if (saved?.signature === holdingsSignature && saved.state) return saved.state;
      }
    } catch (err) {
      rebalanceLogger.warn('Failed to load saved state', err);
    }
    return initializeRebalanceState(currentHoldings, totalEquity);
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [addingStock, setAddingStock] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [activeStep, setActiveStep] = useState<1 | 2>(1);
  const [refinedOrders, setRefinedOrders] = useState<RebalanceOrderItem[]>([]);
  const [isWithdrawal, setIsWithdrawal] = useState(state.cashflow < 0);
  const [cashflowDraft, setCashflowDraft] = useState<string | null>(null);
  const localCashflow = cashflowDraft ?? formatNumber(Math.abs(state.cashflow || 0));
  const [sortBy, setSortBy] = useState<'symbol' | 'weight' | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Price map for execution
  const priceMap = useMemo(() => {
    const map: Record<string, number> = {};
    state.holdings.forEach(h => {
      map[h.symbol] = h.price;
    });
    return map;
  }, [state.holdings]);

  // Memoized summary
  const summary = useMemo(() => calculateSummary(state), [state]);

  // Sorted holdings
  const sortedHoldings = useMemo(() => {
    if (!sortBy) return state.holdings;
    return [...state.holdings].sort((a, b) => {
      if (sortBy === 'symbol') {
        return sortDir === 'asc' ? a.symbol.localeCompare(b.symbol) : b.symbol.localeCompare(a.symbol);
      } else {
        return sortDir === 'asc' ? a.currentWeight - b.currentWeight : b.currentWeight - a.currentWeight;
      }
    });
  }, [state.holdings, sortBy, sortDir]);

  const toggleSort = (col: 'symbol' | 'weight') => {
    if (sortBy === col) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  // Debounced stock search
  useEffect(() => {
    if (!searchQuery || searchQuery.length < 2) {
      return;
    }

    const timeout = setTimeout(async () => {
      setSearchLoading(true);
      const existingSymbols = state.holdings.map(h => h.symbol);
      const results = await searchStocks(searchQuery, existingSymbols);
      setSearchResults(results);
      setSearchLoading(false);
    }, 300);

    return () => clearTimeout(timeout);
  }, [searchQuery, state.holdings]);

  // Handlers
  const handleWeightChange = (symbol: string, value: string) => {
    const weight = parseFloat(value) || 0;
    setState(prev => recalculateOnWeightChange(prev, symbol, weight));
  };

  const handleQtyChange = (symbol: string, value: string) => {
    const qty = parseInt(value, 10) || 0;
    setState(prev => recalculateOnQtyChange(prev, symbol, qty));
  };

  const handleCashflowChange = (value: string) => {
    const cleanValue = value.replace(/,/g, '');
    const cashflow = parseFloat(cleanValue) || 0;
    // If not withdrawal, positive. If withdrawal, negative.
    const signedCashflow = isWithdrawal ? -Math.abs(cashflow) : Math.abs(cashflow);
    setState(prev => recalculateOnCashflowChange(prev, signedCashflow));
  };

  const handleCashflowCommit = () => {
      handleCashflowChange(localCashflow);
      setCashflowDraft(null);
  };

  const handleCashflowKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
        (e.currentTarget as HTMLInputElement).blur();
    }
  };

  const handleToggleSign = () => {
    const newIsWithdrawal = !isWithdrawal;
    setIsWithdrawal(newIsWithdrawal);
    // Apply new sign to CURRENT local value (in case user typed but didn't commit)
    const currentAbs = parseFloat(localCashflow.replace(/,/g, '')) || 0;
    const newCashflow = newIsWithdrawal ? -currentAbs : currentAbs;
    setState(prev => recalculateOnCashflowChange(prev, newCashflow));
  };

  const handleToggleLock = (symbol: string) => {
    setState(prev => toggleLock(prev, symbol));
  };

  const handleLockAll = () => {
    const allLocked = state.holdings.every(h => h.isLocked);
    setState(prev => ({
      ...prev,
      holdings: prev.holdings.map(h => ({ ...h, isLocked: !allLocked }))
    }));
  };

  const allLocked = state.holdings.every(h => h.isLocked);

  const handleEquiweight = () => {
    setState(prev => applyEquiweight(prev));
  };

  const handleReset = () => {
    setCashflowDraft(null);
    const live = onResetToLive?.();
    if (live) {
      setState(resetToOriginal(live.holdings, live.totalEquity));
      setIsWithdrawal(false);
      if (typeof window !== 'undefined') {
        localStorage.removeItem(REBALANCE_STORAGE_KEY);
      }
      return;
    }

    setState(resetToOriginal(currentHoldings, totalEquity));
    setIsWithdrawal(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(REBALANCE_STORAGE_KEY);
    }
  };

  const handleSave = () => {
    try {
      if (typeof window === 'undefined') return;
      const payload = { signature: holdingsSignature, state };
      localStorage.setItem(REBALANCE_STORAGE_KEY, JSON.stringify(payload));
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      rebalanceLogger.warn('Failed to save state', err);
    }
  };

  const handleRemove = (symbol: string) => {
    setState(prev => removeStock(prev, symbol));
  };

  const handleAddStock = async (result: StockSearchResult | string) => {
    const rawSymbol = typeof result === 'string' ? result : result.symbol;
    const cleanSymbol = rawSymbol.trim().toUpperCase();
    if (!cleanSymbol) return;

    // Check if stock already exists in current rebalance state
    if (state.holdings.some(h => h.symbol.toUpperCase() === cleanSymbol)) {
      setAddError(`${cleanSymbol} is already in the portfolio`);
      setTimeout(() => setAddError(null), 3000);
      setSearchQuery('');
      setSearchResults([]);
      return;
    }

    setAddingStock(true);
    setAddError(null);
    try {
      const price = await getStockPrice(cleanSymbol);
      if (price && price > 0) {
        const sector = typeof result === 'string' ? 'Other' : (result.sector || 'Other');
        setState(prev => addStock(prev, cleanSymbol, price, sector));
        setSearchQuery('');
        setSearchResults([]);
      } else {
        setAddError(`Could not fetch price for ${cleanSymbol}.`);
        setTimeout(() => setAddError(null), 4000);
      }
    } catch (err) {
      rebalanceLogger.error('Failed to add stock', err);
      setAddError(`Failed to add ${cleanSymbol}.`);
      setTimeout(() => setAddError(null), 4000);
    } finally {
      setAddingStock(false);
    }
  };

  const handleCopyTrades = async () => {
    if (summary.actions.length === 0) return;

    const lines = [
      `Rebalance Plan (Net: ${summary.netCashImpact >= 0 ? '+' : ''}${formatCurrency(summary.netCashImpact)})`,
      '----------------------------------------',
      ...summary.actions.map(a => 
        `${a.action.padEnd(4)} ${a.symbol.padEnd(10)} ${String(a.qty).padStart(4)} qty  ${formatCurrency(a.value)}`
      ),
      '----------------------------------------',
      `Total Buy:  ${formatCurrency(summary.totalBuyValue)}`,
      `Total Sell: ${formatCurrency(summary.totalSellValue)}`
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (err) {
      rebalanceLogger.error('Failed to copy', err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen
      slots={{
        transition: SlideUp
      }}
      slotProps={{
        paper: {
          className: "glass-card",
          sx: {
            backgroundImage: 'none',
            backgroundColor: 'color-mix(in srgb, var(--dialog) 98%, transparent)',
            backdropFilter: 'blur(20px)',
          }
        }
      }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', padding: 'var(--sat) var(--sar) var(--sab) var(--sal)' }}>
        {/* PERSISTENT 2-STEP HEADER */}
        <Box sx={{ 
          px: { xs: 1, sm: 3 },
          py: 1.5,
          display: 'flex',
          flexWrap: 'wrap', gap: 1,
          alignItems: 'center', 
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--glass-edge)',
          bgcolor: 'color-mix(in srgb, var(--card-alt) 70%, transparent)',
          backdropFilter: 'blur(10px)',
          zIndex: 10
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 3 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <FontAwesomeIcon icon={faScaleBalanced} className="text-brand-secondary-text text-xl" />
              <Typography variant="h6" className="gradient-text font-bold" sx={{ fontSize: '1.05rem', display: { xs: 'none', sm: 'block' } }}>
                Rebalance Portfolio
              </Typography>
            </Box>

            <RebalanceStepper 
              activeStep={activeStep} 
              onStepClick={(step) => {
                if (step === 1) setActiveStep(1);
                if (step === 2 && summary.actions.length > 0) setActiveStep(2);
              }}
              canNavigateToStep={(step) => {
                if (step === 1) return true;
                return summary.actions.length > 0;
              }}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            {activeStep === 1 && <RebalancePreview state={state} />}
            {activeStep === 1 && (
              <Button
                size="small"
                variant="contained"
                disabled={summary.actions.length === 0}
                onClick={() => setActiveStep(2)}
                endIcon={<FontAwesomeIcon icon={faArrowRight} size="xs" />}
                sx={{
                  height: 32, whiteSpace: 'nowrap',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: 'var(--primary-strong)',
                  color: 'var(--highlight)',
                  px: 2,
                  borderRadius: '6px',
                  boxShadow: '0 0 12px color-mix(in srgb, var(--primary-strong) 40%, transparent)',
                  '&:hover': { bgcolor: 'var(--primary-hover)' },
                  '&.Mui-disabled': { bgcolor: 'var(--glass-edge)', color: 'color-mix(in srgb, var(--highlight) 30%, transparent)' }
                }}
              >
                Go Ahead
              </Button>
            )}

            <IconButton 
              aria-label="Close rebalance" onClick={onClose}
              size="small" 
              sx={{ color: 'var(--muted-foreground)', bgcolor: 'var(--glass-fill)', '&:hover': { bgcolor: 'var(--glass-hover)', color: 'var(--highlight)' } }}
            >
              <FontAwesomeIcon icon={faXmark} />
            </IconButton>
          </Box>
        </Box>

        {/* STEP CONTENT CONTAINER */}
        <Box sx={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {activeStep === 1 && (
            <Box sx={{ display: 'flex', height: '100%', overflow: { xs: 'auto', md: 'hidden' },
                flexDirection: { xs: 'column', md: 'row' } }}>
              {/* LEFT PANEL: Table Area (70%) */}
              <Box sx={{ flex: { xs: '0 0 max(22rem, 65dvh)', md: '1 1 70%' }, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border)' }}>
                
                {/* Header */}
                <Box sx={{ 
                  p: { xs: 1.5, md: 2.5 },
                  flexWrap: 'wrap', gap: 1,
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between',
                  borderBottom: '1px solid var(--border-subtle)'
                }}>
                   <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                     <Typography variant="h6" sx={{ color: 'var(--highlight)', fontWeight: 700, fontSize: '1rem' }}>
                       Target Portfolio
                     </Typography>
                     <Chip 
                       label={`${state.holdings.length} stocks`} 
                       size="small" 
                       sx={{ height: 20, fontSize: '0.65rem', bgcolor: 'var(--glass-fill)', color: 'var(--muted-foreground)' }}
                     />
                   </Box>

             {/* Stock Search in Header */}
             <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.5, md: 2 }, position: 'relative', width: { xs: '100%', md: 'auto' } }}>
                 <Box sx={{ width: { xs: 'auto', md: 320 }, minWidth: 0, flex: { xs: 1, md: 'none' }, position: 'relative' }}>
                    <Autocomplete
                      freeSolo
                      filterOptions={(x) => x}
                      options={searchResults}
                      getOptionLabel={(option) => {
                        if (typeof option === 'string') return option;
                        return option.name ? `${option.symbol} - ${option.name}` : `${option.symbol} - ${option.sector}`;
                      }}
                      isOptionEqualToValue={(option, value) => {
                        if (typeof option === 'string' || typeof value === 'string') return option === value;
                        return option.symbol === value.symbol;
                      }}
                      inputValue={searchQuery}
                      onInputChange={(_, value) => {
                        setSearchQuery(value);
                        if (!value || value.length < 2) {
                          setSearchResults([]);
                        }
                      }}
                      onChange={(_, value) => {
                        if (value) {
                          handleAddStock(value);
                        }
                      }}
                      loading={searchLoading || addingStock}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Add stock"
                          size="small"
                          disabled={addingStock}
                          sx={{
                            '& .MuiInputBase-root': { 
                                bgcolor: 'color-mix(in srgb, var(--highlight) 3%, transparent)',
                                borderRadius: '8px', 
                                fontSize: '0.9rem',
                                color: 'var(--highlight)'
                            },
                            '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                          }}
                          slotProps={{
                            ...params.slotProps,

                            input: {
                              ...params.slotProps.input,
                              startAdornment: (
                                  <InputAdornment position="start">
                                      <FontAwesomeIcon icon={faPlus} className="text-dim" size="sm" />
                                  </InputAdornment>
                              ),
                              endAdornment: (
                                <>
                                  {searchLoading || addingStock ? <CircularProgress size={16} /> : null}
                                  {params.slotProps.input.endAdornment}
                                </>
                              ),
                            }
                          }}
                        />
                      )}
                      renderOption={(props, option) => {
                        const { key, ...restProps } = props;
                        return (
                          <li key={option.symbol || key} {...restProps} className="hover:bg-glass-fill cursor-pointer px-3 py-2 border-b border-border-subtle last:border-0">
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                              <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, pr: 1 }}>
                                <span className="font-semibold text-foreground text-sm">{option.symbol}</span>
                                {option.name && (
                                  <span className="text-xs text-muted-foreground truncate max-w-[190px]">{option.name}</span>
                                )}
                              </Box>
                              <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                                <span className="text-xs px-1.5 py-0.5 rounded bg-highlight/10 text-subtle font-mono">
                                  {option.sector || option.exchange}
                                </span>
                              </Box>
                            </Box>
                          </li>
                        );
                      }}
                    />
                    {addError && (
                      <Typography
                        variant="caption"
                        sx={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          mt: 0.5,
                          color: 'var(--loss)',
                          bgcolor: 'color-mix(in srgb, var(--card-alt) 95%, transparent)',
                          px: 1,
                          py: 0.25,
                          borderRadius: 1,
                          border: '1px solid color-mix(in srgb, var(--loss) 30%, transparent)',
                          zIndex: 10,
                          fontSize: '0.75rem',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {addError}
                      </Typography>
                    )}
                 </Box>
                 <Tooltip title="Reset">
                   <IconButton aria-label="Reset plan" onClick={handleReset} size="small" sx={{ height: 32, width: 32, color: 'var(--caution-text)', p: 0, borderRadius: 1.5, bgcolor: 'color-mix(in srgb, var(--caution-text) 10%, transparent)', '&:hover': { color: 'var(--caution-light)', bgcolor: 'color-mix(in srgb, var(--caution-text) 20%, transparent)' } }}>
                     <FontAwesomeIcon icon={faRotateLeft} size="sm" />
                   </IconButton>
                 </Tooltip>
                 <Tooltip title={saveSuccess ? "Saved!" : "Save"}>
                   <IconButton
                     onClick={handleSave}
                     size="small"
                     sx={{ height: 32, width: 32, color: saveSuccess ? 'var(--positive-text)' : 'var(--info-text)', p: 0, borderRadius: 1.5, bgcolor: saveSuccess ? 'color-mix(in srgb, var(--positive-text) 10%, transparent)' : 'color-mix(in srgb, var(--info-text) 12%, transparent)', '&:hover': { bgcolor: saveSuccess ? 'color-mix(in srgb, var(--positive-text) 20%, transparent)' : 'color-mix(in srgb, var(--info-text) 20%, transparent)' } }}
                   >
                     <FontAwesomeIcon icon={faFloppyDisk} size="sm" />
                   </IconButton>
                 </Tooltip>
                 <Tooltip title="Equiweight">
                   <IconButton aria-label="Equal weights" onClick={handleEquiweight} size="small" sx={{ height: 32, width: 32, color: 'var(--brand-secondary-text)', p: 0, borderRadius: 1.5, bgcolor: 'color-mix(in srgb, var(--accent-indigo) 10%, transparent)', '&:hover': { bgcolor: 'color-mix(in srgb, var(--accent-indigo) 20%, transparent)' } }}>
                     <FontAwesomeIcon icon={faScaleBalanced} size="sm" />
                   </IconButton>
                 </Tooltip>
             </Box>
          </Box>

          {/* Table Container - Flex Grow to take remaining height */}
          <Box sx={{ flexGrow: 1, overflow: 'auto', p: 0 }}>
            <Table stickyHeader>
              <TableHead>
                <TableRow>
                  <StyledHeaderCell width={50} align="center">
                    <Tooltip title={allLocked ? "Unlock All" : "Lock All"}>
                      <Checkbox
                        checked={allLocked}
                        onChange={handleLockAll}
                        icon={<FontAwesomeIcon icon={faLockOpen} className="text-disabled" />}
                        checkedIcon={<FontAwesomeIcon icon={faLock} className="text-warning-text" />}
                        size="small"
                        sx={{ p: 0 }}
                      />
                    </Tooltip>
                  </StyledHeaderCell>
                  <StyledHeaderCell sx={{ cursor: 'pointer', '&:hover': { color: 'var(--brand-secondary-text)' } }} onClick={() => toggleSort('symbol')}>
                    Stock {sortBy === 'symbol' && (sortDir === 'asc' ? '↑' : '↓')}
                  </StyledHeaderCell>
                  <StyledHeaderCell align="right">LTP</StyledHeaderCell>
                  <StyledHeaderCell align="right">Cur. Qty</StyledHeaderCell>
                  <StyledHeaderCell align="right" sx={{ cursor: 'pointer', '&:hover': { color: 'var(--brand-secondary-text)' } }} onClick={() => toggleSort('weight')}>
                    Cur. Wt% {sortBy === 'weight' && (sortDir === 'asc' ? '↑' : '↓')}
                  </StyledHeaderCell>
                  <StyledHeaderCell align="center" width={110}>Target Qty</StyledHeaderCell>
                  <StyledHeaderCell align="center" width={110}>Target Wt%</StyledHeaderCell>
                  <StyledHeaderCell align="center" width={100}>Diff</StyledHeaderCell>
                  <StyledHeaderCell width={50}></StyledHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedHoldings.map((h) => {
                  const qtyDiff = h.targetQty - h.currentQty;
                  
                  return (
                    <StyledTableRow key={h.symbol}>
                      <StyledCell align="center">
                        <Checkbox
                          checked={h.isLocked}
                          onChange={() => handleToggleLock(h.symbol)}
                          icon={<FontAwesomeIcon icon={faLockOpen} className="text-disabled" />}
                          checkedIcon={<FontAwesomeIcon icon={faLock} className="text-warning-text" />}
                          size="small"
                          sx={{ p: 0 }}
                        />
                      </StyledCell>
                      <StyledCell>
                        <Typography variant="body2" component="div" sx={{ fontWeight: 600, color: 'var(--highlight)', fontSize: '0.9rem' }}>
                          {h.symbol}
                          {h.isNew && (
                            <Chip 
                              label="NEW" 
                              size="small" 
                              sx={{ ml: 1, height: 16, fontSize: '0.6rem', bgcolor: 'color-mix(in srgb, var(--positive) 20%, transparent)', color: 'var(--positive-text)' }}
                            />
                          )}
                        </Typography>
                        {/* Sector info removed as requested */}
                      </StyledCell>
                      <StyledCell align="right" sx={{ color: 'var(--muted-foreground)' }}>{formatCurrency(h.price)}</StyledCell>
                      <StyledCell align="right" sx={{ color: 'var(--muted-foreground)' }}>{formatNumber(h.currentQty, 0)}</StyledCell>
                      <StyledCell align="right" sx={{ color: 'var(--muted-foreground)' }}>{h.currentWeight.toFixed(2)}%</StyledCell>
                      <StyledCell align="center">
                        <BufferedNumberInput
                          value={h.targetQty}
                          onChange={(val) => handleQtyChange(h.symbol, val)}
                          disabled={h.isLocked}
                          decimalPlaces={0}
                          step={1}
                          min={0}
                          max={999999}
                          width={90}
                          endAdornment={null}
                        />
                      </StyledCell>
                      <StyledCell align="center">
                        <BufferedNumberInput
                          value={h.targetWeight}
                          onChange={(val) => handleWeightChange(h.symbol, val)}
                          disabled={h.isLocked}
                        />
                      </StyledCell>
                      <StyledCell align="center">
                         {(qtyDiff !== 0) && (
                             <Typography variant="body2" sx={{ 
                                 fontWeight: 600,
                                 color: qtyDiff > 0 ? 'var(--positive-text)' : 'var(--loss)'
                             }}>
                                  {qtyDiff > 0 ? '+' : ''}
                                  <AnimatedNumber value={qtyDiff} format={(v) => Math.round(v).toString()} />
                             </Typography>
                         )}
                      </StyledCell>
                      <StyledCell>
                        <IconButton 
                          size="small" 
                          onClick={() => handleRemove(h.symbol)}
                          sx={{ color: 'var(--disabled)', '&:hover': { color: 'var(--loss)' } }}
                        >
                          <FontAwesomeIcon icon={faTrash} size="sm" />
                        </IconButton>
                      </StyledCell>
                    </StyledTableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        </Box>

        {/* RIGHT PANEL: Controls & Summary (30%) */}
        <Box sx={{ flex: { xs: '0 0 max(28rem, 65dvh)', md: '1 1 30%' }, minWidth: { md: 335 }, display: 'flex', flexDirection: 'column', bgcolor: 'color-mix(in srgb, var(--sidebar) 95%, transparent)', borderLeft: '1px solid var(--glass-edge)' }}>
           
           {/* 1. HEADER & CONTROLS (Compact & Receded) */}
           <Box sx={{ p: 2, borderBottom: '1px solid var(--border-subtle)' }}>
              {/* Stats Row */}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                 <Box>
                    <Typography variant="caption" sx={{ color: 'var(--dim)', display: 'block', lineHeight: 1 }}>Current</Typography>
                    <Typography variant="h5" sx={{ color: 'var(--highlight)', fontWeight: 700, lineHeight: 1.2 }}>{formatCurrency(state.totalEquity)}</Typography>
                 </Box>
                 <Box sx={{ textAlign: 'right' }}>
                    <Typography variant="caption" sx={{ color: 'var(--dim)', display: 'block', lineHeight: 1 }}>Net Change</Typography>
                    <Typography variant="h6" sx={{ color: summary.netCashImpact >= 0 ? 'var(--positive-text)' : 'var(--loss)', fontWeight: 600, lineHeight: 1.2 }}>
                        <AnimatedNumber value={summary.netCashImpact} format={formatCurrency} />
                    </Typography>
                 </Box>
              </Box>

              {/* Controls (Integrated Row) */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                   {/* Cashflow Input with Broker Cash Quick-Fill */}
                   <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 200 }}>
                        <Box sx={{ display: 'flex', gap: 0, flex: 1 }}>
                             <Button
                                 size="small"
                                 onClick={() => handleToggleSign()}
                                 sx={{ 
                                     minWidth: 32,
                                     height: 36,
                                     px: 0,
                                     borderRadius: '6px 0 0 6px',
                                     bgcolor: !isWithdrawal ? 'color-mix(in srgb, var(--positive) 15%, transparent)' : 'color-mix(in srgb, var(--loss) 15%, transparent)',
                                     color: !isWithdrawal ? 'var(--positive-text)' : 'var(--loss)',
                                     border: '1px solid',
                                     borderColor: !isWithdrawal ? 'color-mix(in srgb, var(--positive) 20%, transparent)' : 'color-mix(in srgb, var(--loss) 20%, transparent)',
                                     '&:hover': { 
                                         bgcolor: !isWithdrawal ? 'color-mix(in srgb, var(--positive) 25%, transparent)' : 'color-mix(in srgb, var(--loss) 25%, transparent)'
                                     }
                                 }}
                             >
                                 <FontAwesomeIcon icon={!isWithdrawal ? faPlus : faMinus} size="xs" />
                             </Button>
                             <TextField
                                 fullWidth
                                 size="small"
                                 placeholder="Cash"
                                 value={localCashflow}
                                 onChange={(e) => setCashflowDraft(e.target.value)}
                                 onBlur={handleCashflowCommit}
                                 onKeyDown={handleCashflowKeyDown}
                                 sx={{
                                     ...hideSpinners,
                                     '& .MuiInputBase-root': { 
                                         bgcolor: 'color-mix(in srgb, var(--highlight) 3%, transparent)',
                                         color: 'var(--highlight)',
                                         fontSize: '0.9rem',
                                         borderRadius: '0 6px 6px 0',
                                         pl: 1,
                                         height: 36
                                     },
                                     '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' }
                                 }}
                                 slotProps={{
                                   input: {
                                       startAdornment: <Typography sx={{ color: 'var(--muted-foreground)', mr: 0.5, fontSize: '0.8rem' }}>₹</Typography>
                                   }
                                 }}
                             />
                        </Box>
                        {availableCash !== undefined && availableCash > 0 && (
                             <Tooltip title={`Quick-fill with available cash from Zerodha (${formatCurrency(availableCash)})`}>
                                  <Chip
                                       size="small"
                                       label={`Broker: ${formatCurrency(availableCash)}`}
                                       onClick={() => {
                                           setIsWithdrawal(false);
                                           const rounded = Math.floor(availableCash);
                                           setCashflowDraft(null);
                                           setState(prev => recalculateOnCashflowChange(prev, rounded));
                                       }}
                                       sx={{
                                           height: 28,
                                           fontSize: '0.65rem',
                                           cursor: 'pointer',
                                           bgcolor: 'color-mix(in srgb, var(--positive) 12%, transparent)',
                                           color: 'var(--positive-text)',
                                           border: '1px solid color-mix(in srgb, var(--positive) 25%, transparent)',
                                           fontWeight: 600,
                                           whiteSpace: 'nowrap',
                                           '&:hover': { bgcolor: 'color-mix(in srgb, var(--positive) 22%, transparent)' }
                                       }}
                                  />
                             </Tooltip>
                        )}
                   </Box>

                   {/* Diff Threshold */}
                   <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                       <Typography variant="caption" sx={{ color: 'var(--dim)', fontSize: '0.7rem' }}>Diff</Typography>
                       <BufferedNumberInput
                            value={state.diffThreshold}
                            onChange={(val) => setState(prev => setDiffThreshold(prev, parseFloat(val) || 0))}
                            step={0.001}
                            decimalPlaces={3}
                            width={75}
                            height={36}
                            fontSize="0.7rem"
                            endAdornment={null}
                            startAdornment={<Typography sx={{ color: 'var(--muted-foreground)', width: 16, textAlign: 'center', fontSize: '0.7rem', fontWeight: 700 }}>&gt;</Typography>}
                        />
                   </Box>
              </Box>
           </Box>
           
           {/* 2. ORDER BOOK (Prominent) */}
           <Box sx={{ flexGrow: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', bgcolor: 'color-mix(in srgb, var(--overlay) 20%, transparent)' }}>
               <Box sx={{ p: 2, pb: 1, pt: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid color-mix(in srgb, var(--highlight) 3%, transparent)' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', fontSize: '0.75rem' }}>
                            Proposed Trades
                        </Typography>
                        <Chip label={summary.actions.length} size="small" sx={{ height: 18, bgcolor: 'color-mix(in srgb, var(--accent-indigo) 20%, transparent)', color: 'var(--brand-secondary-light)', fontWeight: 700, fontSize: '0.7rem' }} />
                    </Box>

                    {summary.actions.length > 0 && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            {/* Copy Trades */}
                            <Tooltip title={copySuccess ? "Copied!" : "Copy Trades"}>
                                <IconButton 
                                   onClick={handleCopyTrades} 
                                   size="small" 
                                   sx={{ 
                                       height: 26,
                                       width: 26,
                                       color: copySuccess ? 'var(--positive-text)' : 'var(--muted-foreground)',
                                       p: 0, 
                                       borderRadius: 1, 
                                       bgcolor: copySuccess ? 'color-mix(in srgb, var(--positive-text) 10%, transparent)' : 'var(--border-subtle)',
                                       '&:hover': { bgcolor: copySuccess ? 'color-mix(in srgb, var(--positive-text) 20%, transparent)' : 'var(--border)', color: 'var(--highlight)' }
                                   }}
                               >
                                   <FontAwesomeIcon icon={faCopy} size="xs" />
                               </IconButton>
                            </Tooltip>
                        </Box>
                    )}
               </Box>

               {/* Scrollable Area */}
               <Box sx={{ flexGrow: 1, overflow: 'auto', p: 2, pt: 0 }}>
                   {summary.warnings.length > 0 && (
                        <Alert severity="warning" sx={{ mb: 2, py: 0, bgcolor: 'color-mix(in srgb, var(--warning-text) 10%, transparent)', color: 'var(--warning-text)', border: '1px solid color-mix(in srgb, var(--warning-text) 20%, transparent)', '& .MuiAlert-message': { py: 1 } }}>
                            {summary.warnings.map((w) => <div key={w} className="text-xs">{w}</div>)}
                        </Alert>
                   )}

                   {summary.actions.length === 0 ? (
                       <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', color: 'var(--disabled)', gap: 1, opacity: 0.5 }}>
                           <FontAwesomeIcon icon={faScaleBalanced} size="2x" />
                           <Typography variant="body2">Portfolio Balanced</Typography>
                       </Box>
                   ) : (
                       <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                           {summary.actions.map((a) => (
                                <Box key={a.symbol} sx={{ 
                                    display: 'grid', 
                                    gridTemplateColumns: 'minmax(0, 1fr) 80px 200px',
                                    gap: 1,
                                    alignItems: 'center',
                                   py: 0.5,
                                   px: 1,
                                   borderRadius: 1,
                                   bgcolor: a.action === 'BUY' ? 'color-mix(in srgb, var(--positive-text) 5%, transparent)' : 'color-mix(in srgb, var(--loss) 5%, transparent)',
                                   border: '1px solid',
                                   borderColor: a.action === 'BUY' ? 'color-mix(in srgb, var(--positive-text) 15%, transparent)' : 'color-mix(in srgb, var(--loss) 15%, transparent)',
                                   transition: 'all 0.15s',
                                   '&:hover': { bgcolor: a.action === 'BUY' ? 'color-mix(in srgb, var(--positive-text) 10%, transparent)' : 'color-mix(in srgb, var(--loss) 10%, transparent)', borderColor: a.action === 'BUY' ? 'color-mix(in srgb, var(--positive-text) 25%, transparent)' : 'color-mix(in srgb, var(--loss) 25%, transparent)' }
                               }}>
                                   {/* Left: Symbol */}
                                   <Box sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        <Typography variant="body2" sx={{ color: 'var(--highlight)', fontWeight: 600, fontSize: '0.75rem', lineHeight: 1 }}>{a.symbol}</Typography>
                                   </Box>
                                    
                                   {/* Center: Qty */}
                                   <Box sx={{ textAlign: 'right' }}>
                                        <Typography sx={{ 
                                            color: a.action === 'BUY' ? 'var(--positive-text)' : 'var(--loss)',
                                            fontWeight: 700,
                                            fontSize: '0.85rem',
                                            lineHeight: 1,
                                            fontFamily: 'monospace'
                                        }}>
                                            {a.action === 'SELL' ? '-' : '+'}<AnimatedNumber value={a.qty} format={(v) => Math.round(v).toString()} />
                                        </Typography>
                                   </Box>
                                    
                                   {/* Right: Value */}
                                   <Box sx={{ textAlign: 'right' }}>
                                        <Typography sx={{ 
                                            color: a.action === 'BUY' ? 'var(--positive-text)' : 'var(--loss)',
                                            fontWeight: 600,
                                            fontSize: '0.85rem',
                                            lineHeight: 1.2
                                        }}>
                                            {a.action === 'SELL' ? '-' : ''}<AnimatedNumber value={a.value} format={formatCurrency} />
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: 'var(--dim)', fontSize: '0.6rem', lineHeight: 1 }}>
                                            @ <AnimatedNumber value={a.value/a.qty} format={formatCurrency} />
                                        </Typography>
                                   </Box>
                               </Box>
                           ))}
                       </Box>
                   )}
               </Box>
           </Box>


            </Box>
          </Box>
        )}

          {activeStep === 2 && (
            <RebalanceRefineStep
              actions={summary.actions}
              priceMap={priceMap}
              orders={refinedOrders}
              onUpdateOrders={setRefinedOrders}
              onBackToPlan={() => setActiveStep(1)}
            />
          )}
        </Box>
      </Box>
    </Dialog>
  );
}
