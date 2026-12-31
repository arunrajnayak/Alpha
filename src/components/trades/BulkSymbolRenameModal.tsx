'use client';

import { useState, useEffect, useMemo } from 'react';
import {
    Button,
    ComboBox,
    FieldError,
    Input,
    InputGroup,
    Label,
    ListBox,
    Spinner,
    TextField,
} from '@heroui/react';
import { PencilLine } from 'lucide-react';
import { AlphaModal } from '@/components/ui/AlphaModal';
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
    uniqueSymbols,
}: BulkSymbolRenameModalProps) {
    const [oldSymbol, setOldSymbol] = useState<string | null>(null);
    const [newSymbol, setNewSymbol] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    const [validating, setValidating] = useState(false);
    const [ltp, setLtp] = useState<number | null>(null);
    const [symbolError, setSymbolError] = useState<string | null>(null);

    const sortedSymbols = useMemo(() => [...uniqueSymbols].sort(), [uniqueSymbols]);

    useEffect(() => {
        if (isOpen) {
            setOldSymbol(null);
            setNewSymbol('');
            setError('');
            setSymbolError(null);
            setLtp(null);
        }
    }, [isOpen]);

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
                    setSymbolError('Invalid Symbol: Not found on NSE');
                }
            } catch {
                setSymbolError('Validation failed. Please try again.');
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

        if (symbolError) return;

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

    const formId = 'alpha-bulk-rename-form';

    return (
        <AlphaModal
            open={isOpen}
            onClose={onClose}
            disableBackdropClose={isLoading}
            disableEscape={isLoading}
            size="sm"
            maxWidthClass="max-w-[450px]"
            mobileSheet
            title={
                <span className="flex items-center gap-2.5">
                    <PencilLine className="size-5 text-primary-text" aria-hidden />
                    <span className="gradient-text font-bold text-xl">Bulk Rename Symbol</span>
                </span>
            }
            footer={
                <>
                    <Button variant="ghost" isDisabled={isLoading} onPress={onClose}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form={formId}
                        variant="primary"
                        isDisabled={isLoading || !oldSymbol || !newSymbol.trim() || !!symbolError}
                        className="btn-gradient shadow-md"
                    >
                        {isLoading ? 'Processing...' : 'Rename Symbol'}
                    </Button>
                </>
            }
        >
            <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-5 py-1">
                <p className="text-sm text-muted-foreground">
                    Rename a symbol across all trades. This replaces all occurrences of the old symbol
                    with the new one.
                </p>

                <ComboBox
                    aria-label="Current Symbol"
                    selectedKey={oldSymbol}
                    onSelectionChange={(key) => setOldSymbol(key ? String(key) : null)}
                    className="w-full"
                >
                    <Label className="text-xs font-medium text-muted-foreground">Current Symbol</Label>
                    <ComboBox.InputGroup className="bg-glass-fill border border-input rounded-[var(--radius-control)]">
                        <Input placeholder="Select symbol..." className="text-highlight font-mono" />
                        <ComboBox.Trigger />
                    </ComboBox.InputGroup>
                    <ComboBox.Popover className="alpha-popover max-h-64 overflow-y-auto">
                        <ListBox>
                            {sortedSymbols.map((sym) => (
                                <ListBox.Item key={sym} id={sym} textValue={sym} className="font-mono text-sm">
                                    {sym}
                                </ListBox.Item>
                            ))}
                        </ListBox>
                    </ComboBox.Popover>
                </ComboBox>

                <TextField isRequired isInvalid={!!symbolError} className="w-full">
                    <Label className="text-xs font-medium text-muted-foreground">New Symbol</Label>
                    <InputGroup
                        fullWidth
                        className={`bg-glass-fill border rounded-[var(--radius-control)] ${
                            symbolError ? 'border-destructive' : 'border-input'
                        }`}
                    >
                        <InputGroup.Input
                            placeholder="e.g. RELIANCE"
                            required
                            value={newSymbol}
                            onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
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

                {oldSymbol && newSymbol && !symbolError && (
                    <div className="alpha-enter p-4 rounded-xl bg-gradient-to-r from-primary/10 to-brand-secondary/10 border border-border">
                        <p className="text-xs text-muted-foreground">Preview</p>
                        <p className="text-lg font-medium text-foreground mt-1 font-mono">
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
            </form>
        </AlphaModal>
    );
}
