import { PendingTable } from '@/components/ui/PendingTable';
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import React, { useState, useMemo } from 'react';

import { formatMarketDate } from '@/lib/tz';
import { HistoricalHolding } from '@/app/actions';
import { formatCurrency, formatNumber } from '@/lib/format';

interface HoldingsModalProps {
  retry?: () => void;
  open: boolean;
  onClose: () => void;
  date: Date | null;
  holdings: HistoricalHolding[];
  isLoading: boolean;
}

type SortKey = 'symbol' | 'quantity' | 'price' | 'currentValue' | 'pnl';
type SortDirection = 'asc' | 'desc';

function SortIndicator({
  columnKey,
  sortKey,
  sortDirection,
}: {
  columnKey: SortKey;
  sortKey: SortKey;
  sortDirection: SortDirection;
}) {
  if (sortKey !== columnKey) {
    return <ArrowUpDown size={14} className="inline opacity-30 ml-1" />;
  }
  return sortDirection === 'asc' ? (
    <ArrowUp size={14} className="inline ml-1" />
  ) : (
    <ArrowDown size={14} className="inline ml-1" />
  );
}

export default function HoldingsModal({ open, onClose, date, holdings, isLoading, retry }: HoldingsModalProps) {
  const totalValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);

  const [sortKey, setSortKey] = useState<SortKey>('currentValue');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDirection(key === 'symbol' ? 'asc' : 'desc'); // Default to ASC for symbol, DESC for stats
    }
  };

  const sortedHoldings = useMemo(() => {
    return [...holdings].sort((a, b) => {
      let aValue: number | string = 0;
      let bValue: number | string = 0;

      switch (sortKey) {
        case 'symbol':
          aValue = a.symbol;
          bValue = b.symbol;
          break;
        case 'quantity':
          aValue = a.quantity;
          bValue = b.quantity;
          break;
        case 'price':
          aValue = a.price;
          bValue = b.price;
          break;
        case 'currentValue':
          aValue = a.currentValue;
          bValue = b.currentValue;
          break;
        case 'pnl':
          aValue = a.pnl;
          bValue = b.pnl;
          break;
      }

      if (sortKey === 'symbol') {
        return sortDirection === 'asc'
          ? (aValue as string).localeCompare(bValue as string)
          : (bValue as string).localeCompare(aValue as string);
      }

      return sortDirection === 'asc'
        ? (aValue as number) - (bValue as number)
        : (bValue as number) - (aValue as number);
    });
  }, [holdings, sortKey, sortDirection]);

  return (
    <Dialog
      open={open}
      size="wide"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={<div className="flex flex-wrap items-center gap-2">Holdings snapshot</div>}
    >
      {date && (
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border bg-glass-fill p-3">
            {formatMarketDate(date, 'dd MMM yyyy')}
          </div>
          <div className="rounded-lg border border-success/20 bg-success/10 p-3 text-gain">
            {isLoading || retry ? '—' : formatCurrency(totalValue)}
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-4 text-sm">
        {retry ? (
          <button onClick={retry}>Couldn’t load holdings. Retry</button>
        ) : isLoading ? (
          <PendingTable header={renderHeader(sortKey, sortDirection, handleSort)} />
        ) : holdings.length === 0 ? (
          <div className="p-4 text-center">
            <div className="text-sm text-muted-foreground">No holdings found for this date.</div>
          </div>
        ) : (
          <div className="overflow-auto max-h-[60dvh]">
            <table className="alpha-table">
              <thead>{renderHeader(sortKey, sortDirection, handleSort)}</thead>
              <tbody>
                {sortedHoldings.map((h) => {
                  const isProfit = h.pnl >= 0;
                  return (
                    <tr key={h.symbol}>
                      <td>{h.symbol}</td>
                      <td align="right">{formatNumber(h.quantity, 0, 0)}</td>
                      <td align="right">{(h.invested / h.quantity).toFixed(2)}</td>
                      <td align="right">{h.price.toFixed(2)}</td>
                      <td align="right">{formatCurrency(h.currentValue)}</td>
                      <td align="right">
                        <span className={isProfit ? 'text-gain' : 'text-loss'}>
                          {isProfit ? '+' : ''}
                          {formatCurrency(h.pnl)} <br />
                          <span className="text-xs op-70">({h.pnlPercent.toFixed(2)}%)</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function renderHeader(sortKey: SortKey, sortDirection: SortDirection, handleSort: (key: SortKey) => void) {
  return (
    <tr>
      <th onClick={() => handleSort('symbol')} className="cursor-pointer">
        Symbol <SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th align="right" onClick={() => handleSort('quantity')} className="cursor-pointer">
        Qty <SortIndicator columnKey="quantity" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th align="right" onClick={() => handleSort('price')} className="cursor-pointer">
        Avg Price <SortIndicator columnKey="price" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th align="right">Close Price</th>
      <th align="right" onClick={() => handleSort('currentValue')} className="cursor-pointer">
        Value <SortIndicator columnKey="currentValue" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
      <th align="right" onClick={() => handleSort('pnl')} className="cursor-pointer">
        P/L <SortIndicator columnKey="pnl" sortKey={sortKey} sortDirection={sortDirection} />
      </th>
    </tr>
  );
}
