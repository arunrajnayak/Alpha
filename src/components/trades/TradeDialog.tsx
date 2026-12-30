'use client';

import { useState, useEffect } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { ToggleButton } from '@mui/material';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { validateSymbols } from '@/app/actions';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faPenToSquare, faArrowUp, faArrowDown } from '@fortawesome/free-solid-svg-icons';
import { formatCurrency } from '@/lib/format';

type Transaction = {
    id?: number;
    date: Date;
    symbol: string;
    type: string;
    quantity: number;
    price: number;
};

interface TradeDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (data: Transaction) => Promise<void>;
    initialData?: Transaction | null;
}

export default function TradeDialog({ isOpen, onClose, onSubmit, initialData }: TradeDialogProps) {
    const [formData, setFormData] = useState<Transaction>({
        date: new Date(),
        symbol: '',
        type: 'BUY',
        quantity: 0,
        price: 0
    });
    const [loading, setLoading] = useState(false);
    
    // Validation State
    const [validating, setValidating] = useState(false);
    const [ltp, setLtp] = useState<number | null>(null);
    const [symbolError, setSymbolError] = useState<string | null>(null);

    useEffect(() => {
        // Reset validation when dialog opens/closes or initial data changes
        setSymbolError(null);
        setLtp(null);
    }, [isOpen, initialData]);

    useEffect(() => {
        const sym = formData.symbol;
        if (!sym || sym.length < 3) {
             setLtp(null);
             setSymbolError(null);
             setValidating(false);
             return;
        }

        // Debounce validation
        const timeoutId = setTimeout(async () => {
             setValidating(true);
             try {
                 const results = await validateSymbols([sym]);
                 if (results[0]?.isValid) {
                     setLtp(results[0].currentPrice || null);
                     setSymbolError(null);
                 } else {
                     setLtp(null);
                     setSymbolError("Invalid Symbol");
                 }
             } catch {
                 setSymbolError("Validation failed");
             } finally {
                 setValidating(false);
             }
        }, 800);
        
        return () => clearTimeout(timeoutId);
    }, [formData.symbol]);

    useEffect(() => {
        if (!isOpen) return;
        
        const dataToSet = initialData ? {
            ...initialData,
            date: new Date(initialData.date)
        } : {
            date: new Date(),
            symbol: '',
            type: 'BUY',
            quantity: 0,
            price: 0
        };
        // Use setTimeout to push state update to next tick to avoid synchronous update warning
        const timer = setTimeout(() => {
             setFormData(dataToSet);
        }, 0);
        return () => clearTimeout(timer);
    }, [isOpen, initialData]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        await onSubmit(formData);
        setLoading(false);
        onClose();
    };

    const handleTypeChange = (event: React.MouseEvent<HTMLElement>, newType: string | null) => {
        if (newType !== null) {
          setFormData({ ...formData, type: newType });
        }
    };

    return (
        <Dialog 
            open={isOpen} 
            onClose={onClose}
            slotProps={{
                paper: {
                    className: "glass-card",
                    sx: { 
                      backgroundImage: 'none',
                      backgroundColor: 'color-mix(in srgb, var(--popover) 90%, transparent)',
                      backdropFilter: 'blur(20px)',
                      border: '1px solid var(--glass-edge)',
                      borderRadius: '1rem',
                      maxWidth: '450px',
                      width: '100%'
                    }
                }
            }}
        >
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 2, borderBottom: '1px solid var(--border)', pb: 2 }}>
                <FontAwesomeIcon icon={initialData ? faPenToSquare : faPlus} className="text-primary-text text-xl" />
                <span className="gradient-text font-bold text-xl">
                    {initialData ? 'Edit Trade' : 'Add Trade'}
                </span>
            </DialogTitle>
            <form onSubmit={handleSubmit}>
                <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 3, py: 4 }}>
                    <LocalizationProvider dateAdapter={AdapterDateFns}>
                    <DatePicker
                        label="Date"
                        format="dd/MM/yyyy"
                        value={formData.date}
                        onChange={(newValue) => {
                            if (newValue) {
                                setFormData({ ...formData, date: newValue });
                            }
                        }}
                        slotProps={{
                            textField: {
                                fullWidth: true,
                                required: true,
                                slotProps: {
                                    inputLabel: { shrink: true, style: { color: 'var(--muted-foreground)' } }
                                },
                                sx: {
                                    '& .MuiInputBase-root': { color: 'var(--highlight)' },
                                    '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' },
                                    '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' },
                                    '& .MuiSvgIcon-root': { color: 'var(--muted-foreground)' }
                                }
                            }
                        }}
                    />
                    </LocalizationProvider>

                    <TextField
                        label="Symbol"
                        placeholder="e.g. INFY"
                        fullWidth
                        required
                        error={!!symbolError}
                        helperText={symbolError}
                        value={formData.symbol}
                        onChange={e => setFormData({...formData, symbol: e.target.value.toUpperCase()})}
                        slotProps={{
                            input: {
                                sx: { color: 'var(--highlight)', '& .MuiOutlinedInput-notchedOutline': { borderColor: symbolError ? 'var(--destructive)' : 'var(--border)' } },
                                endAdornment: (
                                    <InputAdornment position="end">
                                        {validating && <CircularProgress size={20} sx={{ color: 'var(--muted-foreground)' }} />}
                                        {!validating && ltp && <span className="text-positive-text text-sm font-medium">₹{ltp.toFixed(2)}</span>}
                                    </InputAdornment>
                                )
                            },

                            inputLabel: { style: { color: 'var(--muted-foreground)' } }
                        }} />

                    <div className="flex flex-col gap-2">
                         <span className="text-sm font-medium text-muted-foreground">Type</span>
                         <SegmentedControl
                           value={formData.type}
                           exclusive
                           onChange={handleTypeChange}
                           fullWidth
                           sx={{
                             borderRadius: '0.75rem',
                             padding: '3px',
                             '& .segmented-indicator': {
                               borderRadius: '0.6rem',
                               backgroundColor: formData.type === 'BUY'
                                 ? 'color-mix(in srgb, var(--success) 20%, transparent)'
                                 : 'color-mix(in srgb, var(--destructive) 20%, transparent)',
                               border: formData.type === 'BUY'
                                 ? '1px solid color-mix(in srgb, var(--success) 35%, transparent)'
                                 : '1px solid color-mix(in srgb, var(--destructive) 35%, transparent)',
                               transition:
                                 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms ease, border-color 220ms ease',
                             },
                             '& .MuiToggleButton-root': {
                               borderRadius: '0.6rem',
                               '&.Mui-selected': {
                                 backgroundColor: 'transparent',
                                 '&:hover': { backgroundColor: 'transparent' },
                               },
                             },
                           }}
                         >
                           <ToggleButton
                             value="BUY"
                             sx={{
                               flex: 1,
                               '&.Mui-selected': { color: 'var(--gain)' },
                             }}
                           >
                             <FontAwesomeIcon icon={faArrowUp} className="mr-1" /> BUY
                           </ToggleButton>
                           <ToggleButton
                             value="SELL"
                             sx={{
                               flex: 1,
                               '&.Mui-selected': { color: 'var(--loss)' },
                             }}
                           >
                              <FontAwesomeIcon icon={faArrowDown} className="mr-1" /> SELL
                           </ToggleButton>
                         </SegmentedControl>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <TextField
                            label="Quantity"
                            type="number"
                            required
                            fullWidth
                            value={formData.quantity.toString()}
                            onChange={e => {
                                const val = e.target.value;
                                if (val === '') {
                                    setFormData({...formData, quantity: 0});
                                    return;
                                }
                                // Only allow integers
                                if (!/^\d+$/.test(val)) return;
                                setFormData({...formData, quantity: parseInt(val, 10)})
                            }}
                            slotProps={{
                                input: {
                                    inputProps: { min: 1, step: "1" },
                                    sx: { 
                                        color: 'var(--highlight)',
                                        '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' },
                                        '& input[type=number]': {
                                            MozAppearance: 'textfield',
                                            appearance: 'textfield'
                                        },
                                        '& input[type=number]::-webkit-outer-spin-button': {
                                            WebkitAppearance: 'none',
                                            margin: 0
                                        },
                                        '& input[type=number]::-webkit-inner-spin-button': {
                                            WebkitAppearance: 'none',
                                            margin: 0
                                        }
                                    }
                                },

                                inputLabel: { style: { color: 'var(--muted-foreground)' } }
                            }} />
                        <TextField
                            label="Price (₹)"
                            type="number"
                            required
                            fullWidth
                            value={formData.price.toString()}
                            onChange={e => setFormData({...formData, price: parseFloat(e.target.value)})}
                            slotProps={{
                                input: {
                                    inputProps: { min: 0, step: "any" },
                                    sx: { 
                                        color: 'var(--highlight)',
                                        '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' },
                                        '& input[type=number]': {
                                            MozAppearance: 'textfield',
                                            appearance: 'textfield'
                                        },
                                        '& input[type=number]::-webkit-outer-spin-button': {
                                            WebkitAppearance: 'none',
                                            margin: 0
                                        },
                                        '& input[type=number]::-webkit-inner-spin-button': {
                                            WebkitAppearance: 'none',
                                            margin: 0
                                        }
                                    }
                                },

                                inputLabel: { style: { color: 'var(--muted-foreground)' } }
                            }} />
                    </div>
                    
                    {/* Preview */}
                    {formData.quantity > 0 && formData.price > 0 && (
                        <div className="p-4 rounded-xl bg-gradient-to-r from-primary/10 to-brand-secondary/10 border border-border">
                            <p className="text-sm text-muted-foreground">Total Amount</p>
                            <p className="text-2xl font-bold text-foreground">
                                {formatCurrency(formData.quantity * formData.price, 2, 2)}
                            </p>
                        </div>
                    )}
                </DialogContent>
                
                <DialogActions sx={{ p: 3, borderTop: '1px solid var(--border)', gap: 1 }}>
                    <Button 
                        onClick={onClose} 
                        variant="text"
                        sx={{ color: 'var(--muted-foreground)', '&:hover': { color: 'var(--highlight)', backgroundColor: 'var(--glass-fill)' } }}
                    >
                        Cancel
                    </Button>
                    <Button 
                        type="submit" 
                        disabled={loading}
                        variant="contained"
                        className="btn-gradient"
                        sx={{ 
                           background: 'linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-mid) 100%)',
                           boxShadow: '0 4px 6px -1px color-mix(in srgb, var(--overlay) 10%, transparent), 0 2px 4px -1px color-mix(in srgb, var(--overlay) 6%, transparent)'
                        }}
                    >
                        {loading ? 'Processing...' : (initialData ? 'Update Trade' : 'Add Trade')}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}
