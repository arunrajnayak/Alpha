'use client';
import { PendingTable } from '@/components/ui/PendingTable';

import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import RebalanceImpact from './RebalanceImpact';
import Link from 'next/link';
import { TableVirtuoso } from 'react-virtuoso';
import React, { useState, useMemo } from 'react';
import { formatMarketDate } from '@/lib/tz';
import { formatCurrency, formatNumber } from '@/lib/format';
import { ExitRecord } from '@/lib/exits';

const tableComponents = {
  Table: (props: React.ComponentProps<'table'>) => (
    <table
      {...props}
      className="w-full text-left text-sm relative border-separate border-spacing-0 [&_tbody_tr:hover]:bg-glass-fill"
    />
  ),
};

interface ExitsTableProps {
  exits: ExitRecord[];
  privacyMode?: boolean;
}

type SortKey =
  'sellDate' | 'symbol' | 'quantity' | 'buyDate' | 'changePercent' | 'gainLoss' | 'timeHeld' | 'marketCapCategory';
type SortDirection = 'asc' | 'desc';
type MarketCapCategory = 'Large' | 'Mid' | 'Small' | 'Micro' | 'Nano';

// Stats Component
const StatsSummary = ({ exits, privacyMode = false }: { exits: ExitRecord[]; privacyMode?: boolean }) => {
  const totalExits = exits.length;
  const wins = exits.filter((e) => e.gainLoss > 0).length;
  const winRate = totalExits > 0 ? (wins / totalExits) * 100 : 0;
  const totalPnL = exits.reduce((sum, e) => sum + e.gainLoss, 0);
  const avgReturn = totalExits > 0 ? exits.reduce((sum, e) => sum + e.changePercent, 0) / totalExits : 0;
  const MASK = '••••';

  return (
    <>
      <div className="bg-glass-fill rounded-lg px-2 sm:px-4 py-2 border border-border backdrop-blur-md flex flex-col justify-center min-w-[100px]">
        <div className="text-muted-foreground text-[10px] uppercase font-semibold">Total Exits</div>
        <div className="text-lg font-bold text-foreground leading-tight">
          <AnimatedNumber value={totalExits} />
        </div>
      </div>
      <div className="bg-glass-fill rounded-lg px-2 sm:px-4 py-2 border border-border backdrop-blur-md flex flex-col justify-center min-w-[100px]">
        <div className="text-muted-foreground text-[10px] uppercase font-semibold">Win Rate</div>
        <div className={`text-lg font-bold leading-tight ${winRate >= 50 ? 'text-gain' : 'text-caution-text'}`}>
          <AnimatedNumber value={winRate} decimals={1} suffix="%" />
        </div>
      </div>
      <div className="bg-glass-fill rounded-lg px-2 sm:px-4 py-2 border border-border backdrop-blur-md flex flex-col justify-center min-w-[100px]">
        <div className="text-muted-foreground text-[10px] uppercase font-semibold">Total P&L</div>
        <div className={`text-lg font-bold leading-tight ${totalPnL >= 0 ? 'text-gain' : 'text-loss'}`}>
          {privacyMode ? (
            MASK
          ) : (
            <AnimatedNumber
              value={totalPnL}
              formatOptions={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }}
            />
          )}
        </div>
      </div>
      <div className="bg-glass-fill rounded-lg px-2 sm:px-4 py-2 border border-border backdrop-blur-md flex flex-col justify-center min-w-[100px]">
        <div className="text-muted-foreground text-[10px] uppercase font-semibold">Avg Return</div>
        <div className={`text-lg font-bold leading-tight ${avgReturn >= 0 ? 'text-gain' : 'text-loss'}`}>
          {avgReturn > 0 ? '+' : ''}
          <AnimatedNumber value={avgReturn} decimals={2} suffix="%" />
        </div>
      </div>
    </>
  );
};

// Helper component
const SortIcon = ({ active, direction }: { active: boolean; direction: SortDirection }) => {
  if (!active) {
    return (
      <ArrowUpDown
        size={16}
        className="w-4 h-4 text-disabled opacity-0 group-hover/th:opacity-100 transition-opacity ml-1 inline-block align-middle"
        style={{ fontSize: '1rem' }}
      />
    );
  }
  return direction === 'asc' ? (
    <ArrowUp
      size={16}
      className="w-4 h-4 text-foreground ml-1 inline-block align-middle"
      style={{ fontSize: '1rem' }}
    />
  ) : (
    <ArrowDown
      size={16}
      className="w-4 h-4 text-foreground ml-1 inline-block align-middle"
      style={{ fontSize: '1rem' }}
    />
  );
};

const Th = ({
  id,
  label,
  align = 'left',
  sortKey,
  sortDirection,
  onSort,
}: {
  id: SortKey;
  label: string;
  align?: 'left' | 'right';
  sortKey: SortKey;
  sortDirection: SortDirection;
  onSort: (key: SortKey) => void;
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

export default function ExitsTable({ exits, privacyMode = false }: ExitsTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('sellDate');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [filterCategory, setFilterCategory] = useState<MarketCapCategory | 'All'>('All');

  const filteredExits = useMemo(() => {
    if (filterCategory === 'All') return exits;
    return exits.filter((e) => e.marketCapCategory === filterCategory);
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
      <div className="flex flex-col xl:flex-row justify-between items-end mb-[var(--section-gap)] gap-[var(--section-gap)]">
        <div className="flex flex-col gap-2 sm:gap-4 w-full xl:w-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="page-title">
              <span className="gradient-text">
                <span className="md:hidden">Exits</span>
                <span className="hidden md:inline">Portfolio Exits</span>
              </span>
            </h1>
            <RebalanceImpact privacy={privacyMode} />
          </div>
          <div className="compact-controls grid grid-cols-3 sm:flex sm:flex-wrap gap-2">
            {(['All', 'Large', 'Mid', 'Small', 'Micro', 'Nano'] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setFilterCategory(cat)}
                aria-pressed={filterCategory === cat}
                className={`px-3 md:px-4 py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-medium transition-all cursor-pointer ${
                  filterCategory === cat
                    ? 'bg-brand/20 text-primary-200 ring-1 ring-inset ring-brand/40'
                    : 'bg-glass-fill text-muted-foreground hover:bg-highlight/10 hover:text-foreground'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 w-full xl:w-auto">
          <StatsSummary exits={filteredExits} privacyMode={privacyMode} />
        </div>
      </div>

      <div className="rounded-xl border border-border-subtle bg-overlay/40 backdrop-blur-md">
        <TableVirtuoso
          style={{ height: sortedExits.length ? 'var(--table-height)' : 60 }}
          components={tableComponents}
          data={sortedExits}
          computeItemKey={(_, exit) => exit.id}
          fixedHeaderContent={() => renderHeader(sortKey, sortDirection, handleSort)}
          itemContent={(_, exit) => (
            <>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-subtle whitespace-nowrap">
                {formatMarketDate(exit.sellDate, 'dd MMM yyyy')}
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-medium text-foreground">
                <Link
                  href={`/stock/${encodeURIComponent(exit.symbol)}`}
                  className="hover:text-primary-text hover:underline transition-colors"
                >
                  {exit.symbol}
                </Link>
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-muted-foreground text-xs font-semibold uppercase">
                {exit.marketCapCategory || '-'}
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-subtle font-mono">
                {privacyMode ? '••••' : formatNumber(exit.quantity, 0, 0)}
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-muted-foreground whitespace-nowrap">
                {formatMarketDate(exit.buyDate, 'dd MMM yyyy')}
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-subtle font-mono">
                {exit.buyPrice.toFixed(2)}
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-subtle font-mono">
                {exit.sellPrice.toFixed(2)}
              </td>
              <td
                className={`px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right font-mono font-medium ${exit.changePercent >= 0 ? 'text-gain' : 'text-loss'}`}
              >
                {exit.changePercent > 0 ? '+' : ''}
                {exit.changePercent.toFixed(2)}%
              </td>
              <td
                className={`px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right font-mono font-medium ${exit.gainLoss >= 0 ? 'text-gain' : 'text-loss'}`}
              >
                {privacyMode ? '••••' : formatNumber(exit.gainLoss, 2, 2)}
              </td>
              <td className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 text-right text-muted-foreground font-mono">
                {exit.timeHeld}d
              </td>
            </>
          )}
        />
        {!sortedExits.length && <div className="p-6 text-center text-dim">No exits recorded yet.</div>}
      </div>
    </div>
  );
}

function renderHeader(
  sortKey: SortKey = 'sellDate',
  sortDirection: SortDirection = 'desc',
  handleSort: (key: SortKey) => void = () => {}
) {
  return (
    <tr className="bg-panel text-xs uppercase text-muted-foreground border-b border-border-subtle">
      <Th id="sellDate" label="Sell Date" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th id="symbol" label="Symbol" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th id="marketCapCategory" label="Cap" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th id="quantity" label="Qty" align="right" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th id="buyDate" label="Buy Date" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <th className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-semibold tracking-wider text-right">Buy Avg</th>
      <th className="px-2 py-2.5 sm:px-4 sm:py-4 md:px-6 font-semibold tracking-wider text-right">Sell Avg</th>
      <Th
        id="changePercent"
        label="Change"
        align="right"
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSort={handleSort}
      />
      <Th id="gainLoss" label="P/L" align="right" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
      <Th
        id="timeHeld"
        label="Days"
        align="right"
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSort={handleSort}
      />
    </tr>
  );
}
export function ExitsPending() {
  return <PendingTable header={renderHeader()} />;
}
