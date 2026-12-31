'use client';

import { useState, useEffect, useId } from 'react';
import { motion } from 'motion/react';
import { Button, FieldError, Input, InputGroup, Label, Spinner, TextField } from '@heroui/react';
import { ArrowDown, ArrowUp, PencilLine, Plus } from 'lucide-react';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { MarketDatePicker } from '@/components/ui/MarketDatePicker';
import { springSnappy } from '@/lib/ui-motion';
import { todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
import { validateSymbols } from '@/app/actions';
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
        date: utcMidnightOfISTDate(todayISTYmd()),
        symbol: '',
        type: 'BUY',
        quantity: 0,
        price: 0,
    });
    const [loading, setLoading] = useState(false);
    const tradeTypePillId = useId();

    const [validating, setValidating] = useState(false);
    const [ltp, setLtp] = useState<number | null>(null);
    const [symbolError, setSymbolError] = useState<string | null>(null);
    const [prevResetKey, setPrevResetKey] = useState(() => `${isOpen}:${initialData?.id ?? ''}`);
    const resetKey = `${isOpen}:${initialData?.id ?? ''}`;

    if (prevResetKey !== resetKey) {
        setPrevResetKey(resetKey);
        setSymbolError(null);
        setLtp(null);
    }

    useEffect(() => {
        const sym = formData.symbol;
        const timeoutId = setTimeout(async () => {
            if (!sym || sym.length < 3) {
                setLtp(null);
                setSymbolError(null);
                setValidating(false);
                return;
            }
            setValidating(true);
            try {
                const results = await validateSymbols([sym]);
                if (results[0]?.isValid) {
                    setLtp(results[0].currentPrice || null);
                    setSymbolError(null);
                } else {
                    setLtp(null);
                    setSymbolError('Invalid Symbol');
                }
            } catch {
                setSymbolError('Validation failed');
            } finally {
                setValidating(false);
            }
        }, 800);

        return () => clearTimeout(timeoutId);
    }, [formData.symbol]);

    useEffect(() => {
        if (!isOpen) return;

        const dataToSet = initialData
            ? {
                  ...initialData,
                  date: new Date(initialData.date),
              }
            : {
                  date: utcMidnightOfISTDate(todayISTYmd()),
                  symbol: '',
                  type: 'BUY',
                  quantity: 0,
                  price: 0,
              };
        const timer = setTimeout(() => {
            setFormData(dataToSet);
        }, 0);
        return () => clearTimeout(timer);
    }, [isOpen, initialData]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await onSubmit(formData);
        } finally {
            setLoading(false);
        }
    };

    const formId = 'alpha-trade-dialog-form';

    return (
        <AlphaModal
            open={isOpen}
            onClose={onClose}
            disableBackdropClose={loading}
            disableEscape={loading}
            size="sm"
            maxWidthClass="max-w-[450px]"
            mobileSheet
            title={
                <span className="flex items-center gap-2.5">
                    {initialData ? (
                        <PencilLine className="size-5 text-primary-text" aria-hidden />
                    ) : (
                        <Plus className="size-5 text-primary-text" aria-hidden />
                    )}
                    <span className="gradient-text panel-title">
                        {initialData ? 'Edit Trade' : 'Add Trade'}
                    </span>
                </span>
            }
            footer={
                <>
                    <Button variant="ghost" isDisabled={loading} onPress={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form={formId}
                        variant="primary"
                        isDisabled={loading}
                        className="btn-gradient shadow-md"
                    >
                        {loading ? 'Processing...' : initialData ? 'Update Trade' : 'Add Trade'}
                    </Button>
                </>
            }
        >
            <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-5 py-1">
                <MarketDatePicker
                    label="Date"
                    required
                    value={todayISTYmd(formData.date)}
                    onChange={(date) => {
                        if (date) setFormData({ ...formData, date: utcMidnightOfISTDate(date) });
                    }}
                />

                <TextField isRequired isInvalid={!!symbolError} className="w-full">
                    <Label className="text-xs font-medium text-muted-foreground">Symbol</Label>
                    <InputGroup
                        fullWidth
                        className={`bg-glass-fill border rounded-[var(--radius-control)] ${
                            symbolError ? 'border-destructive' : 'border-input'
                        }`}
                    >
                        <InputGroup.Input
                            placeholder="e.g. INFY"
                            required
                            value={formData.symbol}
                            onChange={(e) =>
                                setFormData({ ...formData, symbol: e.target.value.toUpperCase() })
                            }
                            className="text-highlight font-mono"
                        />
                        <InputGroup.Suffix className="pr-2.5">
                            {validating && <Spinner size="sm" className="text-muted-foreground" />}
                            {!validating && ltp && (
                                <span className="text-positive-text text-xs font-semibold tabular-nums">
                                    ₹{ltp.toFixed(2)}
                                </span>
                            )}
                        </InputGroup.Suffix>
                    </InputGroup>
                    {symbolError && <FieldError className="text-xs text-loss">{symbolError}</FieldError>}
                </TextField>

                <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-muted-foreground">Type</span>
                    <div
                        role="group"
                        aria-label="Trade type"
                        className="relative grid grid-cols-2 gap-0 p-0 rounded-[var(--radius-control)] bg-glass-fill border border-border overflow-hidden"
                    >
                        {(['BUY', 'SELL'] as const).map((side) => {
                            const active = formData.type === side;
                            const isBuy = side === 'BUY';
                            return (
                                <button
                                    key={side}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setFormData({ ...formData, type: side })}
                                    className={`relative z-10 h-[var(--control-height)] rounded-[calc(var(--radius-control)-1px)] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                                        active
                                            ? isBuy
                                                ? 'text-gain'
                                                : 'text-loss'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {active && (
                                        <motion.span
                                            layoutId={tradeTypePillId}
                                            aria-hidden="true"
                                            transition={springSnappy}
                                            className={`pointer-events-none absolute inset-0 -z-10 rounded-[calc(var(--radius-control)-1px)] border ${
                                                isBuy
                                                    ? 'bg-success/20 border-success/35'
                                                    : 'bg-destructive/20 border-destructive/35'
                                            }`}
                                        />
                                    )}
                                    {isBuy ? (
                                        <ArrowUp className="size-3.5" aria-hidden />
                                    ) : (
                                        <ArrowDown className="size-3.5" aria-hidden />
                                    )}
                                    {side}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <TextField isRequired className="w-full">
                        <Label className="text-xs font-medium text-muted-foreground">Quantity</Label>
                        <Input
                            type="number"
                            required
                            min={1}
                            step={1}
                            value={formData.quantity.toString()}
                            onChange={(e) => {
                                const val = e.target.value;
                                if (val === '') {
                                    setFormData({ ...formData, quantity: 0 });
                                    return;
                                }
                                if (!/^\d+$/.test(val)) return;
                                setFormData({ ...formData, quantity: parseInt(val, 10) });
                            }}
                            className="alpha-field bg-glass-fill border border-input text-highlight tabular-nums"
                        />
                    </TextField>

                    <TextField isRequired className="w-full">
                        <Label className="text-xs font-medium text-muted-foreground">Price (₹)</Label>
                        <Input
                            type="number"
                            required
                            min={0}
                            step="any"
                            value={Number.isFinite(formData.price) ? formData.price.toString() : ''}
                            onChange={(e) =>
                                setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })
                            }
                            className="alpha-field bg-glass-fill border border-input text-highlight tabular-nums"
                        />
                    </TextField>
                </div>

                {formData.quantity > 0 && formData.price > 0 && (
                    <div className="alpha-enter p-4 rounded-xl bg-gradient-to-r from-primary/10 to-brand-secondary/10 border border-border">
                        <p className="text-xs text-muted-foreground">Total Amount</p>
                        <p className="text-2xl font-bold text-foreground tabular-nums">
                            {formatCurrency(formData.quantity * formData.price, 2, 2)}
                        </p>
                    </div>
                )}
            </form>
        </AlphaModal>
    );
}
