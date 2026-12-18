'use client';

import React, { useMemo, useState, useId } from 'react';
import { Dialog, DialogTitle, DialogContent, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SwapVertIcon from '@mui/icons-material/SwapVert';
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

type TableFilter = 'ALL' | 'WINNERS' | 'LOSERS' | 'HELD' | 'TRADES';
type SortKey =
  | 'symbol'
  | 'startValue'
  | 'buysValue'
  | 'sellsValue'
  | 'endValue'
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
    className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  ADDED: {
    label: 'Added',
    className: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  TRIMMED: {
    label: 'Trimmed',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  EXITED: {
    label: 'Exited',
    className: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  },
  ROUND_TRIP: {
    label: 'Round-trip',
    className: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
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
      className={`p-0 border-b border-white/10 text-[11px] font-semibold uppercase tracking-wider text-gray-400 whitespace-nowrap bg-slate-900 ${
        align === 'right' ? 'text-right' : 'text-left'
      }`}
    >
      <button
        type="button"
        title={`Sort by ${label}`}
        onClick={() => onSort(columnKey, label)}
        className={`w-full px-3 py-3 flex items-center gap-1 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors ${
          align === 'right' ? 'justify-end' : 'justify-start'
        } ${isSorted ? 'text-white' : ''}`}
      >
        <span>{label}</span>
        {isSorted ? (
          sortDirection === 'asc' ? (
            <ArrowUpwardIcon sx={{ fontSize: 14 }} aria-hidden="true" />
          ) : (
            <ArrowDownwardIcon sx={{ fontSize: 14 }} aria-hidden="true" />
          )
        ) : (
          <SwapVertIcon sx={{ fontSize: 14, opacity: 0.3 }} aria-hidden="true" />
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
    <tr className="hover:bg-white/[0.04] transition-colors border-b border-white/5 last:border-b-0">
      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
        <button
          type="button"
          onClick={() => onSymbolClick?.(row.symbol)}
          className="inline-flex items-center gap-1.5 text-left group focus-visible:outline-2 focus-visible:outline-blue-400 rounded"
        >
          <span className="font-semibold text-white group-hover:text-blue-400 transition-colors">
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
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-gray-400 whitespace-nowrap">
        {privacyMode
          ? '****'
          : Math.abs(row.startQty - row.endQty) < 0.005
          ? formatNumber(row.endQty, 0, 2)
          : `${formatNumber(row.startQty, 0, 2)} → ${formatNumber(row.endQty, 0, 2)}`}
      </td>
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-gray-300 whitespace-nowrap">
        {privacyMode ? '****' : formatCurrency(row.startValue, 0, 0)}
      </td>
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-cyan-300/90 whitespace-nowrap">
        {privacyMode
          ? '****'
          : row.buysValue > 0
          ? formatCurrency(row.buysValue, 0, 0)
          : '—'}
      </td>
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-violet-300/90 whitespace-nowrap">
        {privacyMode
          ? '****'
          : row.sellsValue > 0
          ? formatCurrency(row.sellsValue, 0, 0)
          : '—'}
      </td>
      <td className="px-3 py-2.5 text-xs text-right font-mono tabular-nums text-gray-300 whitespace-nowrap">
        {privacyMode ? '****' : formatCurrency(row.endValue, 0, 0)}
      </td>
      <td
        className={`px-3 py-2.5 text-xs text-right font-mono font-bold tabular-nums whitespace-nowrap ${
          isPositive ? 'text-emerald-400' : 'text-rose-400'
        }`}
      >
        {formatSignedCurrency(row.pnl, privacyMode)}
      </td>
      <td
        className={`px-3 py-2.5 text-xs text-right font-mono tabular-nums whitespace-nowrap ${
          row.returnPct >= 0 ? 'text-emerald-400/90' : 'text-rose-400/90'
        }`}
      >
        {row.returnPct > 0 ? '+' : ''}
        {row.returnPct.toFixed(2)}%
      </td>
      <td
        className={`px-3 py-2.5 text-xs text-right font-mono tabular-nums whitespace-nowrap ${
          row.portfolioImpactPct >= 0 ? 'text-emerald-400/80' : 'text-rose-400/80'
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
  const [filter, setFilter] = useState<TableFilter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('pnl');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState('');
  const titleId = useId();
  const captionId = useId();

  const filteredAndSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = periodData.contributors.filter((row) => {
      if (filter === 'WINNERS' && row.pnl <= 0.005) return false;
      if (filter === 'LOSERS' && row.pnl >= -0.005) return false;
      if (filter === 'HELD' && row.status !== 'HELD') return false;
      if (filter === 'TRADES' && row.activity === 'HELD') return false;
      if (q && !row.symbol.toLowerCase().includes(q)) return false;
      return true;
    });

    const factor = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'symbol') {
        return factor * COLLATOR.compare(a.symbol, b.symbol);
      }
      return factor * (a[sortKey] - b[sortKey]);
    });
  }, [periodData.contributors, search, filter, sortKey, sortDirection]);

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
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      aria-labelledby={titleId}
      slotProps={{
        paper: {
          sx: {
            backgroundColor: '#0f172a',
            backgroundImage: 'none',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '16px',
            color: '#f9fafb',
            maxHeight: '88vh',
          },
        },
      }}
    >
      <DialogTitle
        id={titleId}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          px: 3,
          py: 2,
        }}
      >
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-base font-bold text-white">
            {periodData.label} — All Contributors
          </span>
          <span className="text-xs font-mono text-gray-400">
            ({filteredAndSortedRows.length} of {periodData.contributors.length} stocks)
          </span>
        </div>
        <IconButton
          onClick={onClose}
          size="small"
          aria-label="Close contributors breakdown"
          sx={{ color: '#9ca3af', '&:hover': { color: '#ffffff' } }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {/* Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="relative min-w-[200px] sm:w-64">
            <SearchIcon
              sx={{ fontSize: 16 }}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol..."
              aria-label="Search stocks by symbol"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/70 border border-white/10 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter stocks">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'WINNERS', label: 'Winners' },
                { id: 'LOSERS', label: 'Losers' },
                { id: 'HELD', label: 'Held' },
                { id: 'TRADES', label: 'Entries / Exits' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  filter === f.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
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
          className="overflow-auto max-h-[60vh] rounded-xl border border-white/10 bg-slate-950/50 custom-scrollbar"
        >
          <table className="w-full text-left border-collapse min-w-[760px]">
            <caption id={captionId} className="sr-only">
              {periodData.label} stock profit and loss contribution breakdown
            </caption>
            <thead className="sticky top-0 z-10 bg-slate-900 shadow-sm">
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
                  className="px-3 py-3 border-b border-white/10 text-[11px] font-semibold uppercase tracking-wider text-gray-400 text-right whitespace-nowrap bg-slate-900"
                >
                  Qty
                </th>
                <SortHeaderCell
                  columnKey="startValue"
                  label="Start Val"
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                />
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
                  columnKey="endValue"
                  label="End Val"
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
                  <td colSpan={9} className="px-4 py-12 text-center text-sm text-gray-500">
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
      </DialogContent>
    </Dialog>
  );
}
