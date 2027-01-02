
'use client';

import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidatePortfolioData } from '@/hooks/useQueries';
import { addCorporateAction } from '../actions';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import Link from 'next/link';

export default function CorporateActionsPage() {
    const queryClient = useQueryClient();
    const [formData, setFormData] = useState({
        date: '',
        symbol: '',
        type: 'SPLIT',
        ratio: '',
        newSymbol: '',
        description: ''
    });
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.symbol.trim() || (formData.type === 'SYMBOL_CHANGE'
            ? !formData.newSymbol.trim() || formData.newSymbol.trim() === formData.symbol.trim()
            : !Number.isFinite(Number(formData.ratio)) || Number(formData.ratio) <= 0)) {
            setMessage('Error: Enter a symbol and a positive multiplier or a different new symbol.');
            return;
        }
        setLoading(true);
        try {
            await addCorporateAction(formData);
            void invalidatePortfolioData(queryClient);
            setMessage('Action recorded successfully!');
            setFormData({ ...formData, ratio: '', newSymbol: '', description: '' });
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            setMessage('Error: ' + errorMessage + ' Retry the same action to resume without duplicating it.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="mx-auto max-w-2xl">
            <Link href="/settings" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-1 md:mb-[var(--title-gap)] transition-colors">
                <ArrowLeft className="size-4" />
                <span>Back to Settings</span>
            </Link>
            
            <h1 className="page-title gradient-text mb-[var(--title-gap)]">Corporate Actions</h1>

            <RevealCard immediate>
            <form onSubmit={handleSubmit} className="flex flex-col gap-2 md:gap-6 glass-card panel-body">
                <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Date</label>
                    <input 
                        type="date" 
                        required
                        value={formData.date}
                        onChange={e => setFormData({...formData, date: e.target.value})}
                        className="alpha-field min-w-0 max-w-full w-full bg-overlay/20 border border-border rounded px-3 py-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Symbol</label>
                    <input 
                        type="text" 
                        required
                        value={formData.symbol}
                        onChange={e => setFormData({...formData, symbol: e.target.value.toUpperCase()})}
                        className="alpha-field min-w-0 max-w-full w-full bg-overlay/20 border border-border rounded px-3 py-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1">Type</label>
                    <select 
                        value={formData.type}
                        onChange={e => setFormData({...formData, type: e.target.value})}
                        className="alpha-field min-w-0 max-w-full w-full bg-overlay/20 border border-border rounded px-3 py-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                    >
                        <option value="SPLIT">Split</option>
                        <option value="BONUS">Bonus</option>
                        <option value="SYMBOL_CHANGE">Symbol Change</option>
                    </select>
                </div>

                {formData.type !== 'SYMBOL_CHANGE' && (
                    <div className="alpha-enter min-h-24">
                        <label className="block text-sm font-medium text-muted-foreground mb-1">Ratio / Multiplier</label>
                        <input 
                            type="number" 
                            required min="0" step="any"
                            value={formData.ratio}
                            onChange={e => setFormData({...formData, ratio: e.target.value})}
                            className="alpha-field min-w-0 max-w-full w-full bg-overlay/20 border border-border rounded px-3 py-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                        />
                        <small className="block text-xs text-dim mt-1">
                             {Number(formData.ratio) > 0 && <strong>100 shares → {Number(formData.ratio) * 100} shares. </strong>}For a 1:10 split enter 10. For a 10:1 reverse split enter 0.1.
                        </small>
                    </div>
                )}

                {formData.type === 'SYMBOL_CHANGE' && (
                    <div className="alpha-enter min-h-24">
                        <label className="block text-sm font-medium text-muted-foreground mb-1">New Symbol</label>
                        <input 
                            type="text" 
                            required
                            value={formData.newSymbol}
                            onChange={e => setFormData({...formData, newSymbol: e.target.value.toUpperCase()})}
                            className="alpha-field min-w-0 max-w-full w-full bg-overlay/20 border border-border rounded px-3 py-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                        />
                    </div>
                )}

                <div>
                    <label htmlFor="action-description" className="block text-sm font-medium text-muted-foreground mb-1">Description (optional)</label>
                    <input id="action-description" value={formData.description}
                        onChange={e => setFormData({ ...formData, description: e.target.value })}
                        className="alpha-field w-full border border-border bg-overlay/20 text-foreground" />
                </div>
                <button
                    type="submit" 
                    disabled={loading}
                    className="alpha-action btn-gradient disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {loading ? 'Processing...' : 'Submit Action'}
                </button>

                {message && (
                    <div className={`alpha-enter mt-2 text-sm font-medium ${message.startsWith('Error') ? 'text-loss' : 'text-gain'}`}>
                        {message}
                    </div>
                )}
            </form>
            </RevealCard>
        </div>
    );
}
