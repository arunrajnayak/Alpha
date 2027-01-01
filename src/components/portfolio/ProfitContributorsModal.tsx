'use client';

import CountBadge from '@/components/ui/CountBadge';
import { formatSignedCurrency } from '@/lib/format';
import React, { useMemo, useState, useId } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { AnimatedRow } from '@/components/ui/MotionPrimitives';
import { formatCurrency, formatNumber } from '@/lib/format';
import type {
  PeriodContributorData,
  PeriodStockContributor,
  StockPeriodActivity,
} from '@/lib/types';

interface ProfitContributorsModalProps {
  open: boolean;
  onClose: () => void;
  periodData: PeriodContributorData;
  privacyMode?: boolean;
  onSymbolClick?: (symbol: string) => void;
}

type SortKey =
  | 'symbol'
  | 'buysValue'
  | 'sellsValue'
  | 'pnl'
  | 'returnPct'
  | 'portfolioImpactPct';
type SortDirection = 'asc' | 'desc';

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const ACTIVITY_BADGE: Record<
  StockPeriodActivity,
  { label: string; className: string } | null
> = {
  HELD: null,
  NEW: {
    label: 'New',
    className: 'bg-info/15 text-info-light border-info/30',
  },
  ADDED: {
    label: 'Added',
    className: 'bg-primary/15 text-primary-light border-primary/30',
  },
  TRIMMED: {
    label: 'Trimmed',
    className: 'bg-warning/15 text-warning-light border-warning/30',
  },
  EXITED: {
    label: 'Exited',
    className: 'bg-brand-highlight/15 text-brand-highlight-light border-brand-highlight/30',
  },
  ROUND_TRIP: {
    label: 'Round-trip',
    className: 'bg-chart-9/15 text-chart-9-light border-chart-9/30',
  },
};

function SortHeaderCell({
  columnKey,
  label,
  align = 'right',
  sortKey,
  sortDirection,
  onSort,
}: {
  columnKey: SortKey;
  label: string;
  align?: 'left' | 'right';
  sortKey: SortKey;
  sortDirection: SortDirection;
  onSort: (key: SortKey, label: string) => void;
}) {
  const isSorted = sortKey === columnKey;
  return (
    <th
      scope="col"
      aria-sort={isSorted ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
      className={`p-0 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap bg-card-alt ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      <button
        type="button"
        title={`Sort by ${label}`}
        onClick={() => onSort(columnKey, label)}
        className={`w-full px-3 py-3 flex items-center gap-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary-text transition-colors ${
          align === 'right' ? 'justify-end' : 'justify-start'
        } ${isSorted ? 'text-foreground' : ''}`}
      >
        <span>{label}</span>
        {isSorted ? (
          sortDirection === 'asc' ? (
            <ArrowUp className="size-3.5" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-3.5" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="size-3.5 opacity-30" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

const ContributorRow = React.memo(function ContributorRow({
  row,
  privacyMode,
  onSymbolClick,
}: {
  row: PeriodStockContributor;
  privacyMode: boolean;
  onSymbolClick?: (symbol: string) => void;
}) {
  const badge = ACTIVITY_BADGE[row.activity];
  const isPositive = row.pnl >= 0;

  return (
    <AnimatedRow className="hover:bg-highlight/[0.04] transition-colors border-b border-border-subtle last:border-b-0">
      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
        <button
          type="button"
          onClick={() => onSymbolClick?.(row.symbol)}
          className="inline-flex items-center gap-1.5 text-left group focus-visible:outline-2 focus-visible:outline-primary-text rounded"
        >
          <span className="font-semibold text-foreground group-hover:text-primary-text transition-colors">
            {row.symbol}
          </span>
          {badge && (
            <span
              className={`text-[10px] font-medium px-1.5 py-0.5 rounded border leading-none ${badge.className}`}
            >
              {badge.label}
            </span>
          )}
        </button>
      </td>
      {!privacyMode && (
        <>
          <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
            {Math.abs(row.startQty - row.endQty) < 0.005
              ? formatNumber(row.endQty, 0, 2)
              : `${formatNumber(row.startQty, 0, 2)} → ${formatNumber(row.endQty, 0, 2)}`}
          </td>
          <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-info-light/90 whitespace-nowrap">
            {row.buysValue > 0 ? formatCurrency(row.buysValue, 0, 0) : '—'}
          </td>
          <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-brand-highlight-light/90 whitespace-nowrap">
            {row.sellsValue > 0 ? formatCurrency(row.sellsValue, 0, 0) : '—'}
          </td>
          <td
            className={`px-3 py-2.5 text-xs text-right font-mono font-bold tabular-nums whitespace-nowrap ${
              isPositive ? 'text-gain' : 'text-negative-text'
            }`}
          >
            {formatSignedCurrency(row.pnl, false)}
          </td>
        </>
      )}
      <td
        className={`px-3 py-2.5 text-xs text-right font-mono tabular-nums whitespace-nowrap ${
          row.returnPct >= 0 ? 'text-gain/90' : 'text-negative-text/90'
        }`}
      >
        {row.returnPct > 0 ? '+' : ''}
        {row.returnPct.toFixed(2)}%
      </td>
      <td
        className={`px-3 py-2.5 text-xs text-right font-mono tabular-nums whitespace-nowrap ${
          row.portfolioImpactPct >= 0 ? 'text-gain/80' : 'text-negative-text/80'
        }`}
      >
        {row.portfolioImpactPct > 0 ? '+' : ''}
        {row.portfolioImpactPct.toFixed(2)}%
      </td>
    </AnimatedRow>
  );
});

export default function ProfitContributorsModal({
  open,
  onClose,
  periodData,
  privacyMode = false,
  onSymbolClick,
}: ProfitContributorsModalProps) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('pnl');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState('');
  const captionId = useId();

  const filteredAndSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? periodData.contributors.filter((row) => row.symbol.toLowerCase().includes(q))
      : periodData.contributors;

    const factor = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'symbol') {
        return factor * COLLATOR.compare(a.symbol, b.symbol);
      }
      return factor * (a[sortKey] - b[sortKey]);
    });
  }, [periodData.contributors, search, sortKey, sortDirection]);

  const handleSort = (key: SortKey, label: string) => {
    const nextDir: SortDirection =
      sortKey === key ? (sortDirection === 'asc' ? 'desc' : 'asc') : key === 'symbol' ? 'asc' : 'desc';
    setSortKey(key);
    setSortDirection(nextDir);
    setSortAnnouncement(
      `Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}, ${filteredAndSortedRows.length} stocks`
    );
  };

  return (
    <AlphaModal
      open={open}
      onClose={onClose}
      size="lg"
      maxWidthClass="max-w-6xl"
      mobileSheet
      title={
        <div className="flex items-center gap-3 flex-wrap">
          <span className="panel-title text-foreground">{periodData.label} — All Contributors</span>
          <span className="text-xs font-mono text-muted-foreground font-normal">
            <CountBadge>{filteredAndSortedRows.length} of {periodData.contributors.length} stocks</CountBadge>
          </span>
        </div>
      }
      bodyClassName="p-4 sm:p-6 flex flex-col gap-4"
    >
      {/* Search */}
      <div className="pt-1">
        <div className="relative min-w-[200px] sm:w-64">
          <Search
            className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-dim pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symbol..."
            aria-label="Search stocks by symbol"
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-inset/70 border border-border text-xs text-foreground placeholder:text-dim focus:border-warning/60"
          />
        </div>
      </div>

      <div role="status" className="sr-only">
        {sortAnnouncement}
      </div>

      {/* Scrollable Semantic Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="overflow-auto max-h-[60vh] scroll-fade-b scroll-fade-[20px] rounded-xl border border-border bg-inset/50 custom-scrollbar"
      >
        <table className="w-full text-left border-collapse min-w-[600px]">
          <caption id={captionId} className="sr-only">
            {periodData.label} stock profit and loss contribution breakdown
          </caption>
          <thead className="sticky top-0 z-10 bg-card-alt shadow-sm">
            <tr>
              <SortHeaderCell
                columnKey="symbol"
                label="Symbol"
                align="left"
                sortKey={sortKey}
                sortDirection={sortDirection}
                onSort={handleSort}
              />
              {!privacyMode && (
                <>
                  <th
                    scope="col"
                    className="px-3 py-3 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right whitespace-nowrap bg-card-alt"
                  >
                    Qty
                  </th>
                  <SortHeaderCell
                    columnKey="buysValue"
                    label="Buys"
                    sortKey={sortKey}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeaderCell
                    columnKey="sellsValue"
                    label="Sells"
                    sortKey={sortKey}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeaderCell
                    columnKey="pnl"
                    label="Period P&L"
                    sortKey={sortKey}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  />
                </>
              )}
              <SortHeaderCell
                columnKey="returnPct"
                label="Return %"
                sortKey={sortKey}
                sortDirection={sortDirection}
                onSort={handleSort}
              />
              <SortHeaderCell
                columnKey="portfolioImpactPct"
                label="Impact"
                sortKey={sortKey}
                sortDirection={sortDirection}
                onSort={handleSort}
              />
            </tr>
          </thead>
          <tbody>
            {filteredAndSortedRows.length === 0 ? (
              <tr>
                <td colSpan={privacyMode ? 3 : 7} className="px-4 py-12 text-center text-sm text-dim">
                  No matching stocks found for this filter.
                </td>
              </tr>
            ) : (
              filteredAndSortedRows.map((row) => (
                <ContributorRow
                  key={row.symbol}
                  row={row}
                  privacyMode={privacyMode}
                  onSymbolClick={onSymbolClick}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </AlphaModal>
  );
}
