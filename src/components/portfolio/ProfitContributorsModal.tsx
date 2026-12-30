'use client';

import { Search as SearchIcon, ArrowUp as ArrowUpwardIcon, ArrowDown as ArrowDownwardIcon, ArrowUpDown as SwapVertIcon } from 'lucide-react';
import React, { useMemo, useState, useId } from 'react';
import { Dialog } from '@/components/ui/Dialog';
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

function formatSignedCurrency(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const sign = value > 0.5 ? '+' : value < -0.5 ? '-' : '';
  return `${sign}${formatCurrency(Math.abs(value), 0, 0)}`;
}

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
            <ArrowUpwardIcon size={14} aria-hidden="true" />
          ) : (
            <ArrowDownwardIcon size={14} aria-hidden="true" />
          )
        ) : (
          <SwapVertIcon size={14} opacity={0.3} aria-hidden="true" />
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
    <tr className="hover:bg-highlight/[0.04] transition-colors border-b border-border-subtle last:border-b-0">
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
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
        {privacyMode
          ? '****'
          : Math.abs(row.startQty - row.endQty) < 0.005
          ? formatNumber(row.endQty, 0, 2)
          : `${formatNumber(row.startQty, 0, 2)} → ${formatNumber(row.endQty, 0, 2)}`}
      </td>
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-info-light/90 whitespace-nowrap">
        {privacyMode
          ? '****'
          : row.buysValue > 0
          ? formatCurrency(row.buysValue, 0, 0)
          : '—'}
      </td>
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-brand-highlight-light/90 whitespace-nowrap">
        {privacyMode
          ? '****'
          : row.sellsValue > 0
          ? formatCurrency(row.sellsValue, 0, 0)
          : '—'}
      </td>
      <td
        className={`px-3 py-2.5 text-xs text-right font-mono font-bold tabular-nums whitespace-nowrap ${
          isPositive ? 'text-gain' : 'text-negative-text'
        }`}
      >
        {formatSignedCurrency(row.pnl, privacyMode)}
      </td>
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
    </tr>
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
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }} size="wide"
      title={`${periodData.label} — All Contributors (${filteredAndSortedRows.length} of ${periodData.contributors.length})`}>
      <div className="flex flex-col gap-4">
        {/* Search */}
        <div className="pt-1">
          <div className="relative min-w-[200px] sm:w-64">
            <SearchIcon
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-dim pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search stocks by symbol"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-inset/70 border border-border text-xs text-foreground placeholder:text-dim focus:outline-none focus:border-warning/60"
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
          className="overflow-auto max-h-[60vh] rounded-xl border border-border bg-inset/50 custom-scrollbar"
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
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-dim">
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
      </div>
    </Dialog>
  );
}
