'use client';

import React, { useState, useMemo } from 'react';
import { Button } from '@heroui/react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { format } from 'date-fns';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { AnimatedRow } from '@/components/ui/MotionPrimitives';
import { HistoricalHolding } from '@/app/actions';
import { formatCurrency, formatNumber } from '@/lib/format';
import TableSkeleton from '@/components/ui/TableSkeleton';

interface HoldingsModalProps {
  open: boolean;
  retry?: () => void;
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
    return <ArrowUpDown className="size-3.5 ml-1 opacity-30 inline align-middle" aria-hidden />;
  }
  return sortDirection === 'asc' ? (
    <ArrowUp className="size-3.5 ml-1 inline align-middle" aria-hidden />
  ) : (
    <ArrowDown className="size-3.5 ml-1 inline align-middle" aria-hidden />
  );
}

export default function HoldingsModal({
  open,
  onClose,
  retry,
  date,
  holdings,
  isLoading,
}: HoldingsModalProps) {
  const totalValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);
  const [sortKey, setSortKey] = useState<SortKey>('currentValue');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDirection(key === 'symbol' ? 'asc' : 'desc');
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
    <AlphaModal
      open={open}
      onClose={onClose}
      size="lg"
      maxWidthClass="max-w-4xl"
      mobileSheet
      title="Holdings snapshot"
      bodyClassName="p-0"
    >
      {date && (
        <div className="flex gap-3 p-4 border-b border-border bg-highlight/[0.02]">
          <div className="p-3.5 flex-1 bg-highlight/[0.03] border border-border-subtle rounded-xl">
            <span className="text-[11px] text-muted-foreground block mb-0.5 tracking-widest uppercase">
              Snapshot Date
            </span>
            <div className="text-lg sm:text-xl font-semibold text-highlight">
              {format(date, 'dd MMM yyyy')}
            </div>
          </div>

          <div className="p-3.5 flex-1 bg-highlight/[0.03] border border-border-subtle rounded-xl text-right">
            <span className="text-[11px] text-muted-foreground block mb-0.5 tracking-widest uppercase">
              Total Value
            </span>
            <div className="text-lg sm:text-xl font-semibold text-gain font-mono tabular-nums">
              {formatCurrency(totalValue)}
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <TableSkeleton rows={8} cols={6} className="max-h-[60vh]" />
      ) : retry ? (
        <div className="p-6 text-center text-sm text-muted-foreground flex items-center justify-center gap-3">
          Couldn’t load holdings.
          <Button size="sm" variant="secondary" onPress={retry}>
            Retry
          </Button>
        </div>
      ) : holdings.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          No holdings found for this date.
        </div>
      ) : (
        <div className="overflow-auto max-h-[60vh] scroll-fade-b scroll-fade-[20px]">
          <table className="alpha-table min-w-[560px]">
            <thead>
              <tr>
                <th scope="col" onClick={() => handleSort('symbol')} className="cursor-pointer select-none whitespace-nowrap">
                  Symbol <SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
                </th>
                <th scope="col" align="right" onClick={() => handleSort('quantity')} className="cursor-pointer select-none whitespace-nowrap">
                  Qty <SortIndicator columnKey="quantity" sortKey={sortKey} sortDirection={sortDirection} />
                </th>
                <th scope="col" align="right" onClick={() => handleSort('price')} className="cursor-pointer select-none whitespace-nowrap">
                  Avg Price <SortIndicator columnKey="price" sortKey={sortKey} sortDirection={sortDirection} />
                </th>
                <th scope="col" align="right" className="whitespace-nowrap">
                  Close Price
                </th>
                <th scope="col" align="right" onClick={() => handleSort('currentValue')} className="cursor-pointer select-none whitespace-nowrap">
                  Value <SortIndicator columnKey="currentValue" sortKey={sortKey} sortDirection={sortDirection} />
                </th>
                <th scope="col" align="right" onClick={() => handleSort('pnl')} className="cursor-pointer select-none whitespace-nowrap">
                  P/L <SortIndicator columnKey="pnl" sortKey={sortKey} sortDirection={sortDirection} />
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedHoldings.map((h) => {
                const isProfit = h.pnl >= 0;
                return (
                  <AnimatedRow key={h.symbol}>
                    <td className="font-semibold text-highlight">{h.symbol}</td>
                    <td align="right" className="text-muted-foreground">
                      {formatNumber(h.quantity, 0, 0)}
                    </td>
                    <td align="right" className="text-muted-foreground">
                      {(h.invested / h.quantity).toFixed(2)}
                    </td>
                    <td align="right" className="text-muted-foreground">
                      {h.price.toFixed(2)}
                    </td>
                    <td align="right" className="text-highlight font-medium">
                      {formatCurrency(h.currentValue)}
                    </td>
                    <td align="right">
                      <span className={isProfit ? 'text-gain' : 'text-loss'}>
                        {isProfit ? '+' : ''}
                        {formatCurrency(h.pnl)}
                        <br />
                        <span className="text-xs opacity-75">({h.pnlPercent.toFixed(2)}%)</span>
                      </span>
                    </td>
                  </AnimatedRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AlphaModal>
  );
}
