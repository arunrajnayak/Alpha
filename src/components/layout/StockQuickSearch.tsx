'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { Search, X } from 'lucide-react';
import { Selection } from '@/components/ui/Motion';
import { TextInput } from '@/components/ui/Controls';
import { IconButton } from '@/components/ui/IconButton';
import { timings } from '@/lib/ui-motion';
import { searchStocks, type StockSearchResult } from '@/app/actions/stocks';

interface StockQuickSearchProps {
  open: boolean;
  onClose: () => void;
}

export default function StockQuickSearch({ open, onClose }: StockQuickSearchProps) {
  return <AnimatePresence>{open && <SearchPanel onClose={onClose} />}</AnimatePresence>;
}

function SearchPanel({ onClose }: Pick<StockQuickSearchProps, 'onClose'>) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState<{ query: string; rows: StockSearchResult[]; failed?: boolean }>();
  const [activeIdx, setActiveIdx] = useState(0);
  const trimmed = query.trim();
  const current = response?.query === trimmed ? response : undefined;
  const results = current?.rows ?? [];
  const loading = trimmed.length >= 2 && !current;
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (trimmed.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const rows = await searchStocks(trimmed);
        if (!cancelled) setResponse({ query: trimmed, rows });
      } catch {
        if (!cancelled) setResponse({ query: trimmed, rows: [], failed: true });
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed]);

  const changeQuery = (next: string) => {
    setQuery(next);
    setActiveIdx(0);
    if (next.trim() !== trimmed) setResponse(undefined);
  };

  const move = (index: number) => {
    const next = Math.max(0, Math.min(results.length - 1, index));
    setActiveIdx(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };

  const navigate = useCallback(
    (symbol: string) => {
      onClose();
      router.push(`/stock/${encodeURIComponent(symbol.toUpperCase())}`);
    },
    [onClose, router]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(activeIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(activeIdx - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIdx];
      if (target) {
        navigate(target.symbol);
      } else if (query.trim().length >= 2) {
        navigate(query.trim().toUpperCase());
      }
    }
  };

  return (
        <div
          className="fixed inset-0 z-[120] flex items-start justify-center pt-[12vh] px-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: timings.panel }}
            className="absolute inset-0 bg-overlay/70 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: timings.panel, ease: 'easeOut' }}
            className="relative w-full max-w-lg bg-dialog border border-border rounded-2xl shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Search Input */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border-subtle">
              <Search size={16} aria-hidden className="text-muted-foreground shrink-0" />
              <TextInput
                ref={inputRef}
                type="text"
                value={query}
                onChange={e => changeQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="NSE/BSE symbol or name"
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-dim outline-none"
                aria-label="Search stock"
              />
              <IconButton
                type="button"
                onPress={() => {
                  changeQuery('');
                  inputRef.current?.focus();
                }}
                isDisabled={!query}
                aria-hidden={!query}
                className={`w-6 h-6 flex items-center justify-center shrink-0 text-dim hover:text-foreground rounded transition-opacity ${
                  query ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
                aria-label="Clear search"
              >
                <X size={15} aria-hidden />
              </IconButton>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-glass-fill border border-border text-[10px] font-semibold text-dim">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div className="max-h-[min(340px,60dvh)] overflow-y-auto empty:hidden py-2">
              {loading && (
                <div className="px-4 py-6 text-center text-xs text-dim">Searching…</div>
              )}

              {trimmed.length === 1 && <p className="px-4 py-3 text-xs text-dim">Enter one more character</p>}
              {current && !results.length && (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  {current.failed ? 'Search unavailable.' : 'No matches.'} Press Enter to open <strong>{trimmed.toUpperCase()}</strong>
                </p>
              )}

              {!loading && results.length > 0 && (
                <ul ref={list} role="listbox">
                  {results.map((item, idx) => {
                    const active = idx === activeIdx;
                    return (
                      <li key={`${item.exchange}-${item.symbol}`} className="relative isolate">
                        {active && <Selection id="search-result" className="inset-0 bg-primary/15" />}
                        <button
                          type="button"
                          role="option" aria-selected={active}
                          onMouseEnter={() => setActiveIdx(idx)}
                          onClick={() => navigate(item.symbol)}
                          className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                            active ? '' : 'hover:bg-glass-fill'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-foreground truncate">{item.symbol}</div>
                            {item.name && (
                              <div className="text-[11px] text-muted-foreground truncate">{item.name}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-glass-fill border border-border text-subtle">
                              {item.sector}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-raised text-dim">
                              {item.exchange}
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </div>
  );
}
