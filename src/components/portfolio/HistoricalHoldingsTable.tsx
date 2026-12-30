'use client';

import { HoldingsHeader, historicalColumns } from './HoldingsGrid';
import { TableCells } from '@/components/ui/TableCells';
import EmptyState from '@/components/ui/EmptyState';
import { useState, useMemo } from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { HistoricalHoldingData } from '@/lib/types';

type SortKey = 'symbol' | 'totalPnl' | 'realizedPnl' | 'unrealizedPnl' | 'currentValue' | 'quantity' | 'dividends';
type SortDirection = 'asc' | 'desc';

export default function HistoricalHoldingsTable({
  holdings,
  privacyMode = false,
  onSymbolClick,
}: {
  holdings: HistoricalHoldingData[];
  privacyMode?: boolean;
  onSymbolClick?: (symbol: string) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>('totalPnl');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Sort holdings based on current sort state
  const sortedHoldings = useMemo(() => {
    return [...holdings].sort((a, b) => {
      let aValue: number | string;
      let bValue: number | string;

      switch (sortKey) {
        case 'symbol':
          aValue = a.symbol;
          bValue = b.symbol;
          break;
        case 'quantity':
          aValue = a.quantity;
          bValue = b.quantity;
          break;
        case 'currentValue':
          aValue = a.currentValue;
          bValue = b.currentValue;
          break;
        case 'realizedPnl':
          aValue = a.realizedPnl;
          bValue = b.realizedPnl;
          break;
        case 'unrealizedPnl':
          aValue = a.unrealizedPnl;
          bValue = b.unrealizedPnl;
          break;

        case 'totalPnl':
          aValue = a.totalPnl;
          bValue = b.totalPnl;
          break;
        case 'dividends':
          aValue = a.dividends;
          bValue = b.dividends;
          break;
        default:
          return 0;
      }

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortDirection === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
      }

      return sortDirection === 'asc'
        ? (aValue as number) - (bValue as number)
        : (bValue as number) - (aValue as number);
    });
  }, [holdings, sortKey, sortDirection]);

  const handleSort = (key: SortKey) => {
    const defaultKey = 'totalPnl';
    const defaultDirection = 'desc';
    const isDefault = sortKey === defaultKey && sortDirection === defaultDirection;

    if (sortKey === key && !isDefault) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortKey(defaultKey);
        setSortDirection(defaultDirection);
      }
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  if (holdings.length === 0) {
    return <EmptyState title="No historical holdings found." />;
  }

  const MASK = '••••';
  const formatPnl = (val: number) => {
    if (val === 0) {
      return <span className="text-muted-foreground">{formatCurrency(val, 0, 0)}</span>;
    }
    const isProfit = val > 0;
    return (
      <span className={isProfit ? 'text-gain' : 'text-loss'}>
        {isProfit ? '+' : ''}
        {formatCurrency(val, 0, 0)}
      </span>
    );
  };

  return (
    <div className="glass-card glass-card-no-inset animate-fade-in-up scroll-smooth max-h-[var(--table-height)] overflow-auto">
      <table className="holdings-grid" aria-label="historical holdings table">
        <thead>
          <HoldingsHeader columns={historicalColumns} sortKey={sortKey} direction={sortDirection} onSort={handleSort} />
        </thead>
        <tbody>
          {sortedHoldings.map((h) => {
            const isProfit = h.totalPnl >= 0;
            return (
              <tr key={h.symbol}>
                <TableCells
                  columns={historicalColumns}
                  cells={{
                    symbol: (
                      <th scope="row">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            onClick={() => onSymbolClick?.(h.symbol)}
                            className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left"
                          >
                            {h.symbol}
                          </button>
                        </div>
                      </th>
                    ),
                    quantity: (
                      <td align="right">
                        <span className="text-subtle">
                          {h.quantity > 0 ? (privacyMode ? MASK : formatNumber(h.quantity, 0, 0)) : '-'}
                        </span>
                      </td>
                    ),
                    currentValue: (
                      <td align="right">
                        <span className="text-subtle">
                          {h.quantity > 0 ? (privacyMode ? MASK : formatCurrency(h.currentValue, 0, 0)) : '-'}
                        </span>
                      </td>
                    ),
                    realizedPnl: (
                      <td align="right">
                        {privacyMode ? <span className="text-muted-foreground">{MASK}</span> : formatPnl(h.realizedPnl)}
                      </td>
                    ),
                    unrealizedPnl: (
                      <td align="right">
                        {h.quantity > 0 ? (
                          privacyMode ? (
                            <span className="text-muted-foreground">{MASK}</span>
                          ) : (
                            formatPnl(h.unrealizedPnl)
                          )
                        ) : (
                          <span className="text-disabled">-</span>
                        )}
                      </td>
                    ),
                    dividends: (
                      <td align="right">
                        <span className="text-chart-6-text font-mono font-medium">
                          {h.dividends > 0 ? (
                            privacyMode ? (
                              MASK
                            ) : (
                              formatCurrency(h.dividends, 0, 0)
                            )
                          ) : (
                            <span className="text-disabled">-</span>
                          )}
                        </span>
                      </td>
                    ),
                    totalPnl: (
                      <td align="right">
                        <span
                          className="inline-flex items-center rounded-full px-2 whitespace-nowrap"
                          style={{
                            fontWeight: 'bold',
                            fontSize: '0.75rem',
                            height: '24px',
                            backgroundColor:
                              h.totalPnl === 0
                                ? 'color-mix(in srgb, var(--muted-foreground) 15%, transparent)'
                                : isProfit
                                  ? 'color-mix(in srgb, var(--success) 15%, transparent)'
                                  : 'color-mix(in srgb, var(--destructive) 15%, transparent)',
                            color:
                              h.totalPnl === 0 ? 'var(--muted-foreground)' : isProfit ? 'var(--gain)' : 'var(--loss)',
                            border: 'none',
                          }}
                        >
                          {privacyMode
                            ? MASK
                            : `${isProfit && h.totalPnl !== 0 ? '+' : ''}${formatNumber(h.totalPnl, 0, 0)}`}
                        </span>
                      </td>
                    ),
                  }}
                />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
