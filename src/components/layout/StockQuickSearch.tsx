'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMagnifyingGlass, faXmark } from '@fortawesome/free-solid-svg-icons';
import { searchStocks, type StockSearchResult } from '@/app/actions/stocks';

interface StockQuickSearchProps {
  open: boolean;
  onClose: () => void;
}

export default function StockQuickSearch({ open, onClose }: StockQuickSearchProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<StockSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  // Focus input when opened, clear when closed
  useEffect(() => {
    if (open) {
      setActiveIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  // Debounced server search
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      searchStocks(trimmed)
        .then(res => {
          if (cancelled) return;
          setResults(res);
          setActiveIdx(0);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const navigate = useCallback(
    (symbol: string) => {
      onClose();
      router.push(`/stock/${encodeURIComponent(symbol.toUpperCase())}`);
    },
    [onClose, router]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx(i => Math.min(Math.max(results.length - 1, 0), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx(i => Math.max(0, i - 1));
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
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[120] flex items-start justify-center pt-[12vh] px-4"
          data-back-dismiss
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-overlay/70 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative w-full max-w-lg bg-dialog border border-border rounded-2xl shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Search Input */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border-subtle">
              <FontAwesomeIcon icon={faMagnifyingGlass} className="w-4 h-4 text-muted-foreground shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search NSE/BSE stock symbol or name…"
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-dim outline-none"
                aria-label="Search stock"
              />
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                tabIndex={query ? 0 : -1}
                aria-hidden={!query}
                className={`w-6 h-6 flex items-center justify-center shrink-0 text-dim hover:text-foreground rounded transition-opacity ${
                  query ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
                aria-label="Clear search"
              >
                <FontAwesomeIcon icon={faXmark} className="w-3.5 h-3.5" />
              </button>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-glass-fill border border-border text-[10px] font-semibold text-dim">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div className="max-h-[340px] overflow-y-auto scroll-fade-y scroll-fade-[20px] py-2">
              {loading && (
                <div className="px-4 py-6 text-center text-xs text-dim">Searching…</div>
              )}

              {!loading && query.trim().length < 2 && (
                <div className="px-4 py-6 text-center text-xs text-dim">
                  Enter at least two characters
                </div>
              )}

              {!loading && query.trim().length >= 2 && results.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No matches found. Press <kbd className="px-1 py-0.5 rounded bg-glass-fill border border-border text-[10px]">Enter</kbd> to open <strong className="text-foreground">/stock/{query.trim().toUpperCase()}</strong>
                </div>
              )}

              {!loading && results.length > 0 && (
                <ul role="listbox">
                  {results.map((item, idx) => {
                    const active = idx === activeIdx;
                    return (
                      <li key={`${item.exchange}-${item.symbol}`}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIdx(idx)}
                          onClick={() => navigate(item.symbol)}
                          className={`relative isolate w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                            active ? 'text-primary-text' : 'hover:bg-glass-fill'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="search-result-highlight"
                              className="absolute inset-0 -z-10 bg-primary/15 border-l-2 border-primary"
                              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                            />
                          )}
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
      )}
    </AnimatePresence>
  );
}
