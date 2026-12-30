import { PenLine } from 'lucide-react';
import { Choice, Field, ActionButton } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { useState, useEffect } from 'react';

import { validateSymbols } from '@/app/actions';

interface BulkSymbolRenameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (oldSymbol: string, newSymbol: string) => Promise<void>;
  uniqueSymbols: string[];
}

export default function BulkSymbolRenameModal(props: BulkSymbolRenameModalProps) {
  return props.isOpen ? <RenameEditor {...props} /> : null;
}
function RenameEditor({ isOpen, onClose, onConfirm, uniqueSymbols }: BulkSymbolRenameModalProps) {
  const [oldSymbol, setOldSymbol] = useState<string | null>(null);
  const [newSymbol, setNewSymbol] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [result, setResult] = useState<{ symbol: string; error?: string; price?: number | null }>();
  const symbol = newSymbol.trim();
  const quote = result?.symbol === symbol ? result : undefined;
  const validating = symbol.length >= 3 && !quote;
  const symbolError = quote?.error;
  const ltp = quote?.price;
  useEffect(() => {
    if (symbol.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const [match] = await validateSymbols([symbol]);
        if (!cancelled)
          setResult(
            match?.isValid ? { symbol, price: match.currentPrice } : { symbol, error: 'Symbol not found on NSE' }
          );
      } catch {
        if (!cancelled) setResult({ symbol, error: 'Validation unavailable' });
      }
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [symbol]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validating || isLoading || symbolError) return;
    setError('');

    if (!oldSymbol) {
      setError('Please select a symbol to rename');
      return;
    }

    if (!newSymbol.trim()) {
      setError('Please enter a new symbol name');
      return;
    }

    const trimmedNewSymbol = newSymbol.trim().toUpperCase();

    if (oldSymbol === trimmedNewSymbol) {
      setError('New symbol must be different from the old symbol');
      return;
    }

    if (uniqueSymbols.includes(trimmedNewSymbol)) {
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
      size="default"
      onOpenChange={(next) => {
        if (!next && !isLoading) onClose();
      }}
      title={
        <div className="flex flex-wrap items-center gap-2">
          <PenLine size={28} />
          <span className="gradient-text font-bold text-xl">Bulk Rename Symbol</span>
        </div>
      }
    >
      <form onSubmit={handleSubmit}>
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <p className="text-sm text-muted-foreground">This changes every trade for the selected symbol.</p>

          <Choice
            label="Current Symbol"
            value={oldSymbol ?? ''}
            required
            onChange={(e) => setOldSymbol(e.target.value || null)}
          >
            <option value="">Select symbol</option>
            {[...uniqueSymbols].sort().map((symbol) => (
              <option key={symbol}>{symbol}</option>
            ))}
          </Choice>

          <Field
            label="New Symbol"
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
            error={!!symbolError}
            helperText={symbolError}
            required={true}
          />
          {validating ? (
            <span>Checking symbol…</span>
          ) : ltp ? (
            <span className="text-gain">₹{ltp.toFixed(2)}</span>
          ) : null}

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
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <ActionButton className="gap-2" onPress={onClose} isDisabled={isLoading}>
            Cancel
          </ActionButton>
          <ActionButton
            type="submit"
            className="btn-gradient"
            isDisabled={validating || isLoading || !oldSymbol || !newSymbol.trim() || !!symbolError}
          >
            {isLoading ? 'Processing...' : 'Rename Symbol'}
          </ActionButton>
        </div>
      </form>
    </Dialog>
  );
}
