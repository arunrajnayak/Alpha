'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus } from 'lucide-react';
import { validateSymbols } from '@/app/actions';
import { todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
import { ActionButton, Field } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { Notice } from '@/components/ui/Notice';
import { MarketDatePicker } from '@/components/ui/MarketDatePicker';
import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';
import AnimatedNumber from '@/components/ui/AnimatedNumber';

type Transaction = { id?: number; date: Date; symbol: string; type: string; quantity: number; price: number };
type Props = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (trade: Transaction) => Promise<void>;
  initialData?: Transaction | null;
};

export default function TradeDialog(props: Props) {
  return props.isOpen ? <Editor key={props.initialData?.id ?? 'new'} {...props} /> : null;
}

function Editor({ initialData, onSubmit, onClose }: Props) {
  const originalDay = initialData ? todayISTYmd(new Date(initialData.date)) : null;
  const [day, setDay] = useState<string | null>(originalDay ?? todayISTYmd());
  const [symbol, setSymbol] = useState(initialData?.symbol ?? '');
  const [type, setType] = useState(initialData?.type ?? 'BUY');
  const [quantity, setQuantity] = useState(initialData?.quantity.toString() ?? '');
  const [price, setPrice] = useState(initialData?.price.toString() ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ symbol: string; price?: number | null; error?: string }>();
  const quote = result?.symbol === symbol ? result : undefined;
  useEffect(() => {
    if (symbol.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const [match] = await validateSymbols([symbol]);
        if (!cancelled)
          setResult(match?.isValid ? { symbol, price: match.currentPrice } : { symbol, error: 'Invalid symbol' });
      } catch {
        if (!cancelled) setResult({ symbol, error: 'Validation unavailable' });
      }
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [symbol]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !day || !symbol.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        ...initialData,
        symbol: symbol.trim(),
        type,
        quantity: Number(quantity),
        price: Number(price),
        date: initialData && day === originalDay ? new Date(initialData.date) : utcMidnightOfISTDate(day),
      });
      onClose();
    } catch {
      setError('Could not confirm the save. Check the trades list before retrying.');
    } finally {
      setSaving(false);
    }
  }
  const Icon = initialData ? Pencil : Plus;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      title={
        <span className="flex items-center gap-2">
          <Icon size={18} />
          {initialData ? 'Edit Trade' : 'Add Trade'}
        </span>
      }
    >
      <form onSubmit={submit} className="grid gap-4">
        <div className="text-sm">
          <MarketDatePicker label="Date" value={day} onChange={setDay} />
        </div>
        <Field
          label="Symbol"
          required
          value={symbol}
          onChange={(e) => setSymbol(e.target.value.toUpperCase())}
          error={!!quote?.error}
          helperText={
            quote?.error ??
            (quote?.price ? (
              <AnimatedNumber value={quote.price} prefix="₹" decimals={2} className="text-gain" />
            ) : undefined)
          }
        />
        <SegmentedControl aria-label="Trade type" value={type} onValueChange={setType} className="[&>button]:flex-1">
          <ToggleButton value="BUY">
            <ArrowUp size={15} className="text-gain" />
            Buy
          </ToggleButton>
          <ToggleButton value="SELL">
            <ArrowDown size={15} className="text-loss" />
            Sell
          </ToggleButton>
        </SegmentedControl>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Quantity"
            type="number"
            required
            min={1}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
          <Field
            label="Price (₹)"
            type="number"
            required
            min={0}
            step="any"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
        {Number(quantity) > 0 && Number(price) > 0 && (
          <div className="flex justify-between rounded-lg bg-glass-fill p-3 text-sm">
            Total
            <AnimatedNumber value={Number(price) * Number(quantity)} decimals={2} prefix="₹" />
          </div>
        )}
        {error && <Notice severity="error">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <ActionButton type="button" isDisabled={saving} onPress={onClose}>
            Cancel
          </ActionButton>
          <ActionButton type="submit" className="btn-gradient" isDisabled={saving || !day || !symbol.trim()}>
            {saving ? 'Saving…' : initialData ? 'Save changes' : 'Add trade'}
          </ActionButton>
        </div>
      </form>
    </Dialog>
  );
}
