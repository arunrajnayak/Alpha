'use client';

import { PendingTable } from '@/components/ui/PendingTable';
import { AnimatedRow, RevealCard } from '@/components/ui/MotionPrimitives';
import { useLiveData } from '@/context/LiveDataContext';
import EmptyState from '@/components/ui/EmptyState';
import { useState, useMemo, memo } from 'react';
import { formatCurrency, formatNumber } from '@/lib/format';
import { HistoricalHoldingData } from '@/lib/types';
import { Chip } from '@heroui/react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

type SortKey = 'symbol' | 'totalPnl' | 'realizedPnl' | 'unrealizedPnl' | 'currentValue' | 'quantity' | 'dividends';
type SortDirection = 'asc' | 'desc';

const SortIndicator = memo(function SortIndicator({
  columnKey,
  sortKey,
  sortDirection,
}: {
  columnKey: SortKey;
  sortKey: SortKey;
  sortDirection: SortDirection;
}) {
  if (sortKey !== columnKey) {
    return <ArrowUpDown className="size-3.5 ml-1 opacity-30 inline align-middle alpha-sort" aria-hidden />;
  }
  return sortDirection === 'asc' ? (
    <ArrowUp className="size-3.5 ml-1 inline align-middle alpha-sort" aria-hidden />
  ) : (
    <ArrowDown className="size-3.5 ml-1 inline align-middle alpha-sort" aria-hidden />
  );
});

function renderHeader(
  privacyMode: boolean,
  sortKey: SortKey,
  sortDirection: SortDirection,
  handleSort: (key: SortKey) => void
) {
  return (
    <tr>
      <th
        scope="col"
        onClick={() => handleSort('symbol')}
        className="sticky left-0 top-0 z-20 bg-card cursor-pointer select-none whitespace-nowrap"
      >
        Symbol
        <SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      {!privacyMode && (
        <>
          <th scope="col" align="right" onClick={() => handleSort('quantity')} className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap">
            Hold Qty
            <SortIndicator columnKey="quantity" sortKey={sortKey} sortDirection={sortDirection} />
          </th>
          <th scope="col" align="right" onClick={() => handleSort('currentValue')} className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap">
            Current Value
            <SortIndicator columnKey="currentValue" sortKey={sortKey} sortDirection={sortDirection} />
          </th>
          <th scope="col" align="right" onClick={() => handleSort('realizedPnl')} className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap">
            Realized P/L
            <SortIndicator columnKey="realizedPnl" sortKey={sortKey} sortDirection={sortDirection} />
          </th>
          <th scope="col" align="right" onClick={() => handleSort('unrealizedPnl')} className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap">
            Unrealized P/L
            <SortIndicator columnKey="unrealizedPnl" sortKey={sortKey} sortDirection={sortDirection} />
          </th>
          <th scope="col" align="right" onClick={() => handleSort('dividends')} className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap">
            Dividends
            <SortIndicator columnKey="dividends" sortKey={sortKey} sortDirection={sortDirection} />
          </th>
          <th scope="col" align="right" onClick={() => handleSort('totalPnl')} className="sticky top-0 z-10 bg-card cursor-pointer select-none whitespace-nowrap">
            Total P/L
            <SortIndicator columnKey="totalPnl" sortKey={sortKey} sortDirection={sortDirection} />
          </th>
        </>
      )}
    </tr>
  );
}

export function HistoricalPending() {
  const { privacyMode } = useLiveData();
  return <PendingTable tableClassName="alpha-table compact-rows min-w-max" header={renderHeader(privacyMode, 'totalPnl', 'desc', () => {})} />;
}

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
        return sortDirection === 'asc'
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue);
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

  const animateRows = sortedHoldings.length <= 60;

  if (privacyMode) {
    return (
      <RevealCard immediate className="glass-card p-4 space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {holdings.length} {holdings.length === 1 ? 'Stock' : 'Stocks'}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-2">
          {sortedHoldings.map(({ symbol }) => (
            <button
              key={symbol}
              onClick={() => onSymbolClick?.(symbol)}
              className="min-h-11 rounded-lg bg-glass-fill px-2 text-sm font-semibold wrap-anywhere hover:bg-muted cursor-pointer transition-colors"
            >
              {symbol}
            </button>
          ))}
        </div>
      </RevealCard>
    );
  }

  return (
    <RevealCard immediate className="glass-card glass-card-no-inset scroll-smooth overflow-auto! max-h-[var(--table-height)]">
      <table className="alpha-table compact-rows min-w-[650px]" aria-label="historical holdings table">
        <thead>{renderHeader(privacyMode, sortKey, sortDirection, handleSort)}</thead>
        <tbody>
          {sortedHoldings.map((h) => {
            const isProfit = h.totalPnl >= 0;
            const cells = (
              <>
                <th scope="row" className="sticky left-0 z-10 bg-card font-normal">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      onClick={() => onSymbolClick?.(h.symbol)}
                      className="font-semibold text-foreground hover:text-primary-text hover:underline transition-colors cursor-pointer text-left"
                    >
                      {h.symbol}
                    </button>
                  </div>
                </th>
                {!privacyMode && (
                  <>
                    <td align="right">
                      <span className="text-subtle">{h.quantity > 0 ? formatNumber(h.quantity, 0, 0) : '-'}</span>
                    </td>
                    <td align="right">
                      <span className="text-subtle">{h.quantity > 0 ? formatCurrency(h.currentValue, 0, 0) : '-'}</span>
                    </td>
                    <td align="right">{formatPnl(h.realizedPnl)}</td>
                    <td align="right">
                      {h.quantity > 0 ? formatPnl(h.unrealizedPnl) : <span className="text-disabled">-</span>}
                    </td>
                    <td align="right">
                      <span className="text-chart-6-text font-mono font-medium">
                        {h.dividends > 0 ? formatCurrency(h.dividends, 0, 0) : <span className="text-disabled">-</span>}
                      </span>
                    </td>
                    <td align="right">
                      <Chip
                        size="sm"
                        variant="soft"
                        color={h.totalPnl === 0 ? 'default' : isProfit ? 'success' : 'danger'}
                        className={`h-6 px-2.5 text-xs font-bold tabular-nums rounded-full ${
                          h.totalPnl === 0
                            ? 'bg-muted-foreground/15 text-muted-foreground'
                            : isProfit
                            ? 'bg-success/15 text-gain'
                            : 'bg-destructive/15 text-loss'
                        }`}
                      >
                        <Chip.Label className="px-0">
                          {isProfit && h.totalPnl !== 0 ? '+' : ''}
                          {formatNumber(h.totalPnl, 0, 0)}
                        </Chip.Label>
                      </Chip>
                    </td>
                  </>
                )}
              </>
            );

            return animateRows ? (
              <AnimatedRow key={h.symbol}>{cells}</AnimatedRow>
            ) : (
              <tr key={h.symbol}>{cells}</tr>
            );
          })}
        </tbody>
      </table>
    </RevealCard>
  );
}
