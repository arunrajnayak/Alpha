import { useState, useEffect } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Autocomplete from '@mui/material/Autocomplete';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import DriveFileRenameOutlineIcon from '@mui/icons-material/DriveFileRenameOutline';
import { validateSymbols } from '@/app/actions';

interface BulkSymbolRenameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (oldSymbol: string, newSymbol: string) => Promise<void>;
  uniqueSymbols: string[];
}

export default function BulkSymbolRenameModal({
  isOpen,
  onClose,
  onConfirm,
  uniqueSymbols
}: BulkSymbolRenameModalProps) {
  const [oldSymbol, setOldSymbol] = useState<string | null>(null);
  const [newSymbol, setNewSymbol] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Validation State
  const [validating, setValidating] = useState(false);
  const [ltp, setLtp] = useState<number | null>(null);
  const [symbolError, setSymbolError] = useState<string | null>(null);

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setOldSymbol(null);
      setNewSymbol('');
      setError('');
      setSymbolError(null);
      setLtp(null);
    }
  }, [isOpen]);

  // Debounced validation for new symbol
  useEffect(() => {
    if (!newSymbol || newSymbol.length < 3) {
         setLtp(null);
         setSymbolError(null);
         setValidating(false);
         return;
    }

    const timeoutId = setTimeout(async () => {
         setValidating(true);
         try {
             const results = await validateSymbols([newSymbol]);
             if (results[0]?.isValid) {
                 setLtp(results[0].currentPrice || null);
                 setSymbolError(null);
             } else {
                 setLtp(null);
                 setSymbolError("Invalid Symbol: Not found on NSE");
             }
         } catch {
             setSymbolError("Validation failed. Please try again.");
         } finally {
             setValidating(false);
         }
    }, 800);
    
    return () => clearTimeout(timeoutId);
  }, [newSymbol]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!oldSymbol) {
      setError('Please select a symbol to rename');
      return;
    }

    if (!newSymbol.trim()) {
      setError('Please enter a new symbol name');
      return;
    }

    if (symbolError) {
        // Prevent submit if symbol is invalid
        return; 
    }

    const trimmedNewSymbol = newSymbol.trim().toUpperCase();

    if (oldSymbol === trimmedNewSymbol) {
      setError('New symbol must be different from the old symbol');
      return;
    }

    if (uniqueSymbols.includes(trimmedNewSymbol)) {
      // Warning about merging
      // We allow it but maybe should prompt? For now showing error as per previous logic, but user might WANT merge.
      // previous implementation blocked it. sticking to blocking for safety unless logic changes.
      setError(`Symbol "${trimmedNewSymbol}" already exists. Merging is not supported yet.`);
      return;
    }

    setIsLoading(true);
    try {
      await onConfirm(oldSymbol, trimmedNewSymbol);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename symbol');
    } finally {
      setIsLoading(false);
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
        <DriveFileRenameOutlineIcon sx={{ fontSize: 28, color: 'var(--primary-text)' }} />
        <span className="gradient-text font-bold text-xl">
          Bulk Rename Symbol
        </span>
      </DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 3, py: 4 }}>
          <p className="text-sm text-muted-foreground">
            Rename a symbol across all trades. This replaces all occurrences of the old symbol with the new one.
          </p>

          <Autocomplete
              options={uniqueSymbols.sort()}
              value={oldSymbol}
              onChange={(event, newValue) => {
                  setOldSymbol(newValue);
              }}
              renderInput={(params) => (
                  <TextField 
                      {...params} 
                      label="Current Symbol" 
                      required
                      sx={{ 
                          '& .MuiInputBase-root': { color: 'var(--highlight)' },
                          '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' },
                          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' },
                          '& .MuiSvgIcon-root': { color: 'var(--muted-foreground)' }
                      }}
                      slotProps={{
                        ...params.slotProps,
                        inputLabel: { style: { color: 'var(--muted-foreground)' } }
                      }}
                  />
              )}
              slots={{
                paper: ({ children }) => (
                    <Paper sx={{ backgroundColor: 'var(--popover)', color: 'var(--highlight)' }}>{children}</Paper>
                )
              }}
          />

          <TextField
            label="New Symbol"
            placeholder="e.g. RELIANCE"
            fullWidth
            required
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
            error={!!symbolError}
            helperText={symbolError}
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

          {oldSymbol && newSymbol && !symbolError && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-primary/10 to-brand-secondary/10 border border-border">
              <p className="text-sm text-muted-foreground">Preview</p>
              <p className="text-lg font-medium text-foreground mt-1">
                <span className="text-caution-text">{oldSymbol}</span>
                <span className="text-dim mx-3">→</span>
                <span className="text-gain">{newSymbol.toUpperCase()}</span>
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30">
              <p className="text-sm text-loss">{error}</p>
            </div>
          )}
        </DialogContent>
        
        <DialogActions sx={{ p: 3, borderTop: '1px solid var(--border)', gap: 1 }}>
          <Button 
            onClick={onClose} 
            variant="text"
            disabled={isLoading}
            sx={{ color: 'var(--muted-foreground)', '&:hover': { color: 'var(--highlight)', backgroundColor: 'var(--glass-fill)' } }}
          >
            Cancel
          </Button>
          <Button 
            type="submit"
            disabled={isLoading || !oldSymbol || !newSymbol.trim() || !!symbolError}
            variant="contained"
            className="btn-gradient"
            sx={{ 
               background: 'linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-mid) 100%)',
               boxShadow: '0 4px 6px -1px color-mix(in srgb, var(--overlay) 10%, transparent), 0 2px 4px -1px color-mix(in srgb, var(--overlay) 6%, transparent)'
            }}
          >
            {isLoading ? 'Processing...' : 'Rename Symbol'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
