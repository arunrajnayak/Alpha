'use client';

import { PendingTable } from '@/components/ui/PendingTable';
import { useLiveData } from '@/context/LiveDataContext';
import FinancialValue from '@/components/ui/FinancialValue';
import RebalanceImpact from './RebalanceImpact';
import Link from 'next/link';
import { TableVirtuoso } from 'react-virtuoso';
import React, { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { formatCurrency, formatNumber } from '@/lib/format';
import { ExitRecord } from '@/lib/exits';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import { RevealCard } from '@/components/ui/MotionPrimitives';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

const tableComponents = {
  Table: (props: React.ComponentProps<'table'>) => <table {...props} className="compact-rows max-md:text-xs w-full whitespace-nowrap text-left text-sm relative border-separate border-spacing-0 [&_tbody_tr:hover]:bg-glass-fill" />,
};

interface ExitsTableProps {
  exits: ExitRecord[];
  privacyMode?: boolean;
}

type SortKey = 'sellDate' | 'symbol' | 'quantity' | 'buyDate' | 'changePercent' | 'gainLoss' | 'timeHeld' | 'marketCapCategory';
type SortDirection = 'asc' | 'desc';
type MarketCapCategory = 'Large' | 'Mid' | 'Small' | 'Micro' | 'Nano';

// Stats Component
const StatsSummary = ({ exits, privacyMode = false }: { exits: ExitRecord[]; privacyMode?: boolean }) => {
    const totalExits = exits.length;
    const wins = exits.filter(e => e.gainLoss > 0).length;
    const winRate = totalExits > 0 ? (wins / totalExits) * 100 : 0;
    const totalPnL = exits.reduce((sum, e) => sum + e.gainLoss, 0);
    const avgReturn = totalExits > 0 ? exits.reduce((sum, e) => sum + e.changePercent, 0) / totalExits : 0;

    return (
        <>
            <div className="bg-glass-fill rounded-lg px-2.5 sm:px-3 py-1.5 border border-border backdrop-blur-md flex flex-col justify-center min-w-[84px] min-h-11 md:min-h-[52px] max-md:wrap-anywhere">
                <div className="text-muted-foreground text-[9px] uppercase font-semibold leading-tight">Total Exits</div>
                <div className="text-sm sm:text-base font-bold text-foreground leading-tight"><FinancialValue value={totalExits} /></div>
            </div>
            <div className="bg-glass-fill rounded-lg px-2.5 sm:px-3 py-1.5 border border-border backdrop-blur-md flex flex-col justify-center min-w-[84px] min-h-11 md:min-h-[52px] max-md:wrap-anywhere">
                <div className="text-muted-foreground text-[9px] uppercase font-semibold leading-tight">Win Rate</div>
                <div className={`text-sm sm:text-base font-bold leading-tight ${winRate >= 50 ? 'text-gain' : 'text-caution-text'}`}>
                    {winRate.toFixed(1)}%
                </div>
            </div>
            {!privacyMode && (
              <div className="bg-glass-fill rounded-lg px-2.5 sm:px-3 py-1.5 border border-border backdrop-blur-md flex flex-col justify-center min-w-[84px] min-h-11 md:min-h-[52px] max-md:wrap-anywhere">
                  <div className="text-muted-foreground text-[9px] uppercase font-semibold leading-tight">Total P&L</div>
                  <div className={`text-sm sm:text-base font-bold leading-tight ${totalPnL >= 0 ? 'text-gain' : 'text-loss'}`}>
                      {formatCurrency(totalPnL, 0, 0)}
                  </div>
              </div>
            )}
            <div className="bg-glass-fill rounded-lg px-2.5 sm:px-3 py-1.5 border border-border backdrop-blur-md flex flex-col justify-center min-w-[84px] min-h-11 md:min-h-[52px] max-md:wrap-anywhere">
                <div className="text-muted-foreground text-[9px] uppercase font-semibold leading-tight">Avg Return</div>
                <div className={`text-sm sm:text-base font-bold leading-tight ${avgReturn >= 0 ? 'text-gain' : 'text-loss'}`}>
                    {avgReturn > 0 ? '+' : ''}{avgReturn.toFixed(2)}%
                </div>
            </div>
        </>
    );
};

// Helper component
const SortIcon = ({ active, direction }: { active: boolean; direction: SortDirection }) => {
  if (!active) {
    return <ArrowUpDown className="size-3.5 opacity-30 inline ml-1 align-middle" aria-hidden />;
  }
  return direction === 'asc' 
    ? <ArrowUp className="size-3.5 inline ml-1 align-middle" aria-hidden />
    : <ArrowDown className="size-3.5 inline ml-1 align-middle" aria-hidden />;
};

const Th = ({ 
    id, 
    label, 
    align = 'left',
    sortKey,
    sortDirection,
    onSort
}: { 
    id: SortKey, 
    label: string, 
    align?: 'left' | 'right',
    sortKey: SortKey,
    sortDirection: SortDirection,
    onSort: (key: SortKey) => void
}) => (
  <th 
      className={`px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-semibold tracking-wider cursor-pointer select-none group/th hover:text-foreground transition-colors ${align === 'right' ? 'text-right' : 'text-left'}`}
      onClick={() => onSort(id)}
  >
      <div className={`flex items-center ${align === 'right' ? 'justify-end' : 'justify-start'}`}>
          {label}
          <SortIcon active={sortKey === id} direction={sortDirection} />
      </div>
  </th>
);


function renderHeader(privacyMode: boolean, sortKey: SortKey, sortDirection: SortDirection, handleSort: (key: SortKey) => void) {
  return (
    <tr className="bg-panel text-xs uppercase text-muted-foreground border-b border-border-subtle">
      <Th id="sellDate" label="Sell Date" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th id="symbol" label="Symbol" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th id="marketCapCategory" label="Cap" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      {!privacyMode && <Th id="quantity" label="Qty" align="right" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />}
      <Th id="buyDate" label="Buy Date" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <th className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-semibold tracking-wider text-right">Buy Avg</th>
      <th className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-semibold tracking-wider text-right">Sell Avg</th>
      <Th id="changePercent" label="Change" align="right" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      {!privacyMode && <Th id="gainLoss" label="P/L" align="right" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />}
      <Th id="timeHeld" label="Days" align="right" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
    </tr>
  );
}

export function ExitsPending() {
  const { privacyMode } = useLiveData();
  return <PendingTable tableClassName="alpha-table compact-rows min-w-max" header={renderHeader(privacyMode, 'sellDate', 'desc', () => {})} />;
}

export default function ExitsTable({ exits, privacyMode = false }: ExitsTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('sellDate');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [filterCategory, setFilterCategory] = useState<MarketCapCategory | 'All'>('All');

  const filteredExits = useMemo(() => {
      if (filterCategory === 'All') return exits;
      return exits.filter(e => e.marketCapCategory === filterCategory);
  }, [exits, filterCategory]);

  const handleSort = (key: SortKey) => {
    const defaultKey = 'sellDate';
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

  const sortedExits = useMemo(() => {
    return [...filteredExits].sort((a, b) => {
      const isAsc = sortDirection === 'asc';
      let valA: string | number | Date | undefined = a[sortKey];
      let valB: string | number | Date | undefined = b[sortKey];

      // Handle undefined for marketCapCategory sorting
      if (valA === undefined) valA = '';
      if (valB === undefined) valB = '';

      if (valA instanceof Date) valA = valA.getTime();
      if (valB instanceof Date) valB = valB.getTime();

      if (valA === valB) return 0;
      // TS sees valA/valB as union, simple comparison works for primitive values we reduced them to
      return (valA > valB ? 1 : -1) * (isAsc ? 1 : -1);
    });
  }, [filteredExits, sortKey, sortDirection]);

  return (
    <div>
        <div className="mb-[var(--title-gap)]">
             <h1 className="page-title">
                <span className="gradient-text">
                    <span className="md:hidden">Exits</span>
                    <span className="hidden md:inline">Portfolio Exits</span>
                </span>
             </h1>
        </div>

        <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-[var(--title-gap)] gap-[var(--section-gap)]">
             <SegmentedControl
               value={filterCategory}
               exclusive
               size="medium"
               aria-label="Filter exits by market cap"
               onChange={(_, next) => { if (next) setFilterCategory(next); }}
               className="w-fit max-w-full max-sm:[&_.MuiToggleButton-root]:px-2"
             >
                {(['All', 'Large', 'Mid', 'Small', 'Micro', 'Nano'] as const).map(cat => (
                    <SegmentedOption key={cat} value={cat}>
                        {cat}
                    </SegmentedOption>
                ))}
             </SegmentedControl>
             
             <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full xl:w-auto">
                <RevealCard immediate index={0} className={`grid ${privacyMode ? 'grid-cols-3' : 'grid-cols-2 md:grid-cols-4'} gap-1.5 md:gap-2 flex-1 xl:flex-initial`}>
                   <StatsSummary exits={filteredExits} privacyMode={privacyMode} />
                </RevealCard>
                <RebalanceImpact privacy={privacyMode} />
             </div>
        </div>

    <RevealCard immediate index={1} className="rounded-xl border border-border-subtle bg-overlay/40 backdrop-blur-md">
      <TableVirtuoso style={{ height: sortedExits.length ? 'var(--table-height)' : 60 }}
        components={tableComponents} data={sortedExits}
        computeItemKey={(_, exit) => exit.id}
        fixedHeaderContent={() => (
          renderHeader(privacyMode, sortKey, sortDirection, handleSort)
        )} itemContent={(_, exit) => (
              <>
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-subtle whitespace-nowrap">
                  {format(exit.sellDate, 'dd MMM yyyy')}
                </td>
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-medium text-foreground">
                  <Link
                    href={`/stock/${encodeURIComponent(exit.symbol)}`}
                    className="max-md:inline-flex max-md:items-center hover:text-primary-text hover:underline transition-colors"
                  >
                    {exit.symbol}
                  </Link>
                </td>
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-muted-foreground text-xs font-semibold uppercase">
                   {exit.marketCapCategory || '-'}
                </td>
                {!privacyMode && (
                  <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-subtle font-mono">
                    {formatNumber(exit.quantity, 0, 0)}
                  </td>
                )}
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-muted-foreground whitespace-nowrap">
                  {format(exit.buyDate, 'dd MMM yyyy')}
                </td>
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-subtle font-mono">
                  {exit.buyPrice.toFixed(2)}
                </td>
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-subtle font-mono">
                  {exit.sellPrice.toFixed(2)}
                </td>
                <td className={`px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right font-mono font-medium ${exit.changePercent >= 0 ? 'text-gain' : 'text-loss'}`}>
                  {exit.changePercent > 0 ? '+' : ''}{exit.changePercent.toFixed(2)}%
                </td>
                {!privacyMode && (
                  <td className={`px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right font-mono font-medium ${exit.gainLoss >= 0 ? 'text-gain' : 'text-loss'}`}>
                    {formatNumber(exit.gainLoss, 2, 2)}
                  </td>
                )}
                <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-muted-foreground font-mono">
                  {exit.timeHeld}d
                </td>
              </>
        )} />
      {!sortedExits.length && <div className="p-6 text-center text-dim">No exits recorded yet.</div>}
    </RevealCard>
    </div>
  );
}
