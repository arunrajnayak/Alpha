'use client';

import React, { useMemo, useState, useRef, useId, useCallback } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTrophy,
  faArrowTrendUp,
  faArrowTrendDown,
  faScaleBalanced,
} from '@fortawesome/free-solid-svg-icons';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import SearchIcon from '@mui/icons-material/Search';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useLiveData } from '@/context/LiveDataContext';
import type {
  ContributorPeriodKey,
  PeriodContributorData,
  PeriodContributorsResponse,
  PeriodStockContributor,
  StockPeriodActivity,
} from '@/lib/types';

interface ProfitContributorsCardProps {
  data: PeriodContributorsResponse | null | undefined;
  isLoading?: boolean;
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

const PERIOD_TABS: { key: ContributorPeriodKey; shortLabel: string; label: string }[] = [
  { key: 'WTD', shortLabel: 'WTD', label: 'Week to Date' },
  { key: '7D', shortLabel: 'Last 7D', label: 'Last 7 Days' },
  { key: 'MTD', shortLabel: 'MTD', label: 'Month to Date' },
  { key: '30D', shortLabel: 'Last 30D', label: 'Last 30 Days' },
  { key: 'YTD', shortLabel: 'YTD', label: 'Year to Date' },
  { key: '1Y', shortLabel: 'Last 1Y', label: 'Last 1 Year' },
  { key: 'ALL', shortLabel: 'All', label: 'All Time' },
];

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

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const LEADERBOARD_LIMIT = 6;

function formatCompactINR(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const sign = value > 0.5 ? '+' : value < -0.5 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(2)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

function formatSignedCurrency(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const sign = value > 0.5 ? '+' : value < -0.5 ? '-' : '';
  return `${sign}${formatCurrency(Math.abs(value), 0, 0)}`;
}

function formatDateRangeLabel(startYmd: string, endYmd: string): string {
  const fmt = (ymd: string, withYear: boolean) => {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    });
  };
  const sameYear = startYmd.slice(0, 4) === endYmd.slice(0, 4);
  if (startYmd === endYmd) return fmt(endYmd, true);
  return `${fmt(startYmd, !sameYear)} – ${fmt(endYmd, true)}`;
}

function round2(n: number): number {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

function LeaderboardColumn({
  title,
  items,
  totalSideAmount,
  tone,
  privacyMode,
  onSymbolClick,
  emptyMessage,
}: {
  title: string;
  items: PeriodStockContributor[];
  totalSideAmount: number;
  tone: 'gain' | 'loss';
  privacyMode: boolean;
  onSymbolClick?: (symbol: string) => void;
  emptyMessage: string;
}) {
  const isGain = tone === 'gain';
  const maxAbs = items.length > 0 ? Math.max(...items.map((i) => Math.abs(i.pnl)), 1) : 1;

  return (
    <div className="bg-slate-950/40 rounded-xl border border-white/5 overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <FontAwesomeIcon
            icon={isGain ? faArrowTrendUp : faArrowTrendDown}
            className={isGain ? 'text-emerald-400 text-sm' : 'text-rose-400 text-sm'}
            aria-hidden="true"
          />
          <h4 className={`text-sm font-semibold ${isGain ? 'text-emerald-300' : 'text-rose-300'}`}>
            {title}
          </h4>
        </div>
        <span className="text-xs font-mono font-semibold tabular-nums text-gray-400">
          {privacyMode
            ? '****'
            : formatSignedCurrency(totalSideAmount, false)}
        </span>
      </div>

      <div className="p-2.5 flex-1">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-gray-500 text-center">
            <FontAwesomeIcon icon={faScaleBalanced} className="text-2xl mb-2 opacity-40" aria-hidden="true" />
            <p className="text-xs">{emptyMessage}</p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {items.map((stock, idx) => {
              const barPct = Math.min(100, (Math.abs(stock.pnl) / maxAbs) * 100);
              const sharePct =
                Math.abs(totalSideAmount) > 0
                  ? (Math.abs(stock.pnl) / Math.abs(totalSideAmount)) * 100
                  : 0;
              const badge = ACTIVITY_BADGE[stock.activity];

              return (
                <li key={stock.symbol}>
                  <button
                    type="button"
                    onClick={() => onSymbolClick?.(stock.symbol)}
                    className="w-full text-left relative rounded-lg px-3 py-2 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-blue-400 transition-colors group overflow-hidden"
                  >
                    {/* Proportional background contribution bar */}
                    <div
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                        isGain ? 'bg-emerald-500/[0.09]' : 'bg-rose-500/[0.09]'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />

                    <div className="relative flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center flex-shrink-0 ${
                            isGain
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm text-white group-hover:text-blue-300 transition-colors truncate">
                              {stock.symbol}
                            </span>
                            {badge && (
                              <span
                                className={`text-[10px] font-medium px-1.5 py-0.5 rounded border leading-none ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-500 truncate">
                            {stock.sector || stock.marketCapCategory || 'Equity'}
                            {' · '}
                            {sharePct.toFixed(1)}% of {isGain ? 'gains' : 'losses'}
                          </div>
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <div
                          className={`text-sm font-bold font-mono tabular-nums ${
                            isGain ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatSignedCurrency(stock.pnl, privacyMode)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-gray-400">
                          {stock.returnPct > 0 ? '+' : ''}
                          {stock.returnPct.toFixed(2)}%
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function SortHeader({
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
      className={`p-0 text-[11px] font-semibold uppercase tracking-wider text-gray-400 whitespace-nowrap ${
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

export default function ProfitContributorsCard({
  data,
  isLoading = false,
  privacyMode = false,
  onSymbolClick,
}: ProfitContributorsCardProps) {
  const { data: liveContextData } = useLiveData();
  const [selectedPeriod, setSelectedPeriod] = useState<ContributorPeriodKey>('7D');
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TableFilter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('pnl');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tableCaptionId = useId();
  const tablistId = useId();

  // Merge live WebSocket prices onto the selected period's active holdings when market is live
  const activePeriodData: PeriodContributorData | null = useMemo(() => {
    if (!data) return null;
    const base = data.periods[selectedPeriod];
    if (!base) return null;

    const liveStreamActive =
      data.isLive &&
      liveContextData &&
      (liveContextData.marketStatus === 'OPEN' || liveContextData.marketStatus === 'PRE_OPEN') &&
      liveContextData.allHoldings.length > 0;

    if (!liveStreamActive) return base;

    const livePriceBySymbol = new Map<string, number>();
    for (const h of liveContextData.allHoldings) {
      if (h.currentPrice > 0) {
        livePriceBySymbol.set(h.symbol, h.currentPrice);
      }
    }

    if (livePriceBySymbol.size === 0) return base;

    let totalPnl = 0;
    let totalGains = 0;
    let totalLosses = 0;
    let endPortfolioValue = 0;
    let gainersCount = 0;
    let losersCount = 0;

    const totalCapitalAtRisk = base.contributors.reduce((sum, c) => sum + c.capitalAtRisk, 0);
    const impactDenominator =
      base.baselinePortfolioValue > 0 ? base.baselinePortfolioValue : totalCapitalAtRisk;

    const updated = base.contributors.map((c) => {
      const livePrice = c.endQty > 0.001 ? livePriceBySymbol.get(c.symbol) : undefined;
      if (!livePrice) {
        totalPnl += c.pnl;
        if (c.pnl > 0.005) {
          totalGains += c.pnl;
          gainersCount++;
        } else if (c.pnl < -0.005) {
          totalLosses += c.pnl;
          losersCount++;
        }
        endPortfolioValue += c.endValue;
        return c;
      }

      const endValue = round2(c.endQty * livePrice);
      const pnl = round2(endValue - c.startValue + c.sellsValue - c.buysValue);
      const returnPct = c.capitalAtRisk > 0 ? round2((pnl / c.capitalAtRisk) * 100) : 0;
      const portfolioImpactPct = impactDenominator > 0 ? round2((pnl / impactDenominator) * 100) : 0;

      totalPnl += pnl;
      if (pnl > 0.005) {
        totalGains += pnl;
        gainersCount++;
      } else if (pnl < -0.005) {
        totalLosses += pnl;
        losersCount++;
      }
      endPortfolioValue += endValue;

      return {
        ...c,
        currentPrice: round2(livePrice),
        endValue,
        pnl,
        returnPct,
        portfolioImpactPct,
      };
    });

    updated.sort((a, b) => b.pnl - a.pnl);

    return {
      ...base,
      totalPnl: round2(totalPnl),
      totalGains: round2(totalGains),
      totalLosses: round2(totalLosses),
      endPortfolioValue: round2(endPortfolioValue),
      gainersCount,
      losersCount,
      contributors: updated,
    };
  }, [data, selectedPeriod, liveContextData]);

  const { topWinners, topLosers } = useMemo(() => {
    if (!activePeriodData) return { topWinners: [], topLosers: [] };
    const winners = activePeriodData.contributors
      .filter((c) => c.pnl > 0.005)
      .sort((a, b) => b.pnl - a.pnl)
      .slice(0, LEADERBOARD_LIMIT);
    const losers = activePeriodData.contributors
      .filter((c) => c.pnl < -0.005)
      .sort((a, b) => a.pnl - b.pnl)
      .slice(0, LEADERBOARD_LIMIT);
    return { topWinners: winners, topLosers: losers };
  }, [activePeriodData]);

  const filteredAndSortedRows = useMemo(() => {
    if (!activePeriodData) return [];
    const q = search.trim().toLowerCase();

    const filtered = activePeriodData.contributors.filter((row) => {
      if (filter === 'WINNERS' && row.pnl <= 0.005) return false;
      if (filter === 'LOSERS' && row.pnl >= -0.005) return false;
      if (filter === 'HELD' && row.status !== 'HELD') return false;
      if (filter === 'TRADES' && row.activity === 'HELD') return false;

      if (q) {
        const symMatch = row.symbol.toLowerCase().includes(q);
        const secMatch = (row.sector || '').toLowerCase().includes(q);
        if (!symMatch && !secMatch) return false;
      }
      return true;
    });

    const factor = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'symbol') {
        return factor * COLLATOR.compare(a.symbol, b.symbol);
      }
      return factor * (a[sortKey] - b[sortKey]);
    });
  }, [activePeriodData, search, filter, sortKey, sortDirection]);

  const selectPeriod = useCallback((key: ContributorPeriodKey) => {
    setSelectedPeriod(key);
    const btn = tabRefs.current[key];
    btn?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, []);

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const idx = PERIOD_TABS.findIndex((t) => t.key === selectedPeriod);
      if (idx === -1) return;

      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PERIOD_TABS.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + PERIOD_TABS.length) % PERIOD_TABS.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = PERIOD_TABS.length - 1;
      else return;

      e.preventDefault();
      const nextKey = PERIOD_TABS[nextIdx].key;
      selectPeriod(nextKey);
      tabRefs.current[nextKey]?.focus();
    },
    [selectedPeriod, selectPeriod]
  );

  const handleSort = (key: SortKey, label: string) => {
    let nextDir: SortDirection = key === 'symbol' ? 'asc' : 'desc';
    if (sortKey === key) {
      nextDir = sortDirection === 'asc' ? 'desc' : 'asc';
    }
    setSortKey(key);
    setSortDirection(nextDir);
    setSortAnnouncement(
      `Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}, ${filteredAndSortedRows.length} stocks`
    );
  };

  if (isLoading && !data) {
    return (
      <div className="glass-card p-6 animate-pulse">
        <div className="flex flex-col md:flex-row justify-between gap-4 mb-6">
          <div className="h-8 w-64 bg-slate-800/60 rounded-xl" />
          <div className="h-10 w-96 max-w-full bg-slate-800/60 rounded-xl" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-20 bg-slate-800/50 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-72 bg-slate-800/40 rounded-xl" />
          <div className="h-72 bg-slate-800/40 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!data || !activePeriodData) {
    return null;
  }

  const dateRangeLabel = formatDateRangeLabel(
    activePeriodData.startDate,
    activePeriodData.endDate
  );

  return (
    <section
      aria-labelledby={tablistId}
      className="glass-card p-5 md:p-6 flex flex-col gap-5"
    >
      {/* Header + Period Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 flex-wrap">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-500/5 flex items-center justify-center flex-shrink-0">
            <FontAwesomeIcon icon={faTrophy} className="text-amber-400 text-lg" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 id={tablistId} className="text-sm font-bold text-gray-200 uppercase tracking-wider">
                Profit &amp; Loss Contributors
              </h3>
              {data.isLive && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open' : 'Live'}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              {dateRangeLabel}
              {selectedPeriod === '7D' && data.isLive ? ' · Today + last 6 days' : ''}
              {activePeriodData.baselineDate && selectedPeriod !== 'ALL'
                ? ` · vs ${formatDateRangeLabel(activePeriodData.baselineDate, activePeriodData.baselineDate)} close`
                : ''}
            </p>
          </div>
        </div>

        {/* Period Tablist — single scrollable row */}
        <div
          role="tablist"
          aria-label="Contribution time period"
          onKeyDown={handleTabKeyDown}
          className="flex items-center gap-1 overflow-x-auto pb-1 xl:pb-0 bg-slate-950/50 p-1 rounded-xl border border-white/10"
        >
          {PERIOD_TABS.map((tab) => {
            const isSelected = selectedPeriod === tab.key;
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[tab.key] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectPeriod(tab.key)}
                title={tab.label}
                className={`relative flex-none px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 ${
                  isSelected
                    ? 'bg-blue-600/20 text-blue-200 border-b-2 border-blue-400'
                    : 'text-gray-400 hover:text-white hover:bg-white/5 border-b-2 border-transparent'
                }`}
              >
                {tab.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabpanel Body */}
      <div role="tabpanel" aria-label={`${activePeriodData.label} contributors`} className="flex flex-col gap-5">
        {!activePeriodData.hasData ? (
          <div className="rounded-xl border border-white/5 bg-slate-950/40 py-10 px-4 text-center">
            <FontAwesomeIcon icon={faScaleBalanced} className="text-3xl text-gray-600 mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-300">
              No trading activity or price movement recorded for {activePeriodData.label} yet.
            </p>
            <p className="text-xs text-gray-500 mt-1">
              Data will appear automatically once the session opens or trades are recorded.
            </p>
          </div>
        ) : (
          <>
            {/* Summary Metrics Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-slate-950/40 border border-white/5 p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Net Period P&amp;L
                </div>
                <div
                  className={`text-lg md:text-xl font-bold font-mono tabular-nums mt-1 ${
                    activePeriodData.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatSignedCurrency(activePeriodData.totalPnl, privacyMode)}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {activePeriodData.gainersCount} gainers · {activePeriodData.losersCount} losers
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/40 border border-white/5 p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Total Gains
                </div>
                <div className="text-lg md:text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                  {formatSignedCurrency(activePeriodData.totalGains, privacyMode)}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  Top:{' '}
                  <span className="text-gray-300 font-medium">
                    {topWinners[0]?.symbol ?? '—'}
                  </span>
                  {topWinners[0] ? ` (${formatCompactINR(topWinners[0].pnl, privacyMode)})` : ''}
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/40 border border-white/5 p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Total Losses
                </div>
                <div className="text-lg md:text-xl font-bold font-mono tabular-nums text-rose-400 mt-1">
                  {formatSignedCurrency(activePeriodData.totalLosses, privacyMode)}
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  Biggest drag:{' '}
                  <span className="text-gray-300 font-medium">
                    {topLosers[0]?.symbol ?? '—'}
                  </span>
                  {topLosers[0] ? ` (${formatCompactINR(topLosers[0].pnl, privacyMode)})` : ''}
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/40 border border-white/5 p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Entries &amp; Exits
                </div>
                <div className="text-sm font-semibold font-mono tabular-nums text-gray-200 mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className="text-cyan-300">
                    +{formatCompactINR(activePeriodData.totalBuys, privacyMode).replace(/^\+/, '')}
                  </span>
                  <span className="text-gray-600">/</span>
                  <span className="text-violet-300">
                    -{formatCompactINR(activePeriodData.totalSells, privacyMode).replace(/^-/, '')}
                  </span>
                </div>
                <div className="text-[11px] text-gray-500 mt-1">
                  Bought / Sold in period ({activePeriodData.contributors.length} stocks)
                </div>
              </div>
            </div>

            {/* Dual Leaderboard */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <LeaderboardColumn
                title="Biggest Profit Contributors"
                items={topWinners}
                totalSideAmount={activePeriodData.totalGains}
                tone="gain"
                privacyMode={privacyMode}
                onSymbolClick={onSymbolClick}
                emptyMessage="No profitable stocks in this period"
              />
              <LeaderboardColumn
                title="Biggest Loss Drags"
                items={topLosers}
                totalSideAmount={activePeriodData.totalLosses}
                tone="loss"
                privacyMode={privacyMode}
                onSymbolClick={onSymbolClick}
                emptyMessage="No losing stocks in this period"
              />
            </div>

            {/* Expandable Full Breakdown */}
            <div className="border-t border-white/5 pt-3">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <button
                  type="button"
                  aria-expanded={showAll}
                  onClick={() => setShowAll((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400"
                >
                  <span>
                    {showAll
                      ? 'Hide full stock breakdown'
                      : `Show full breakdown (${activePeriodData.contributors.length} stocks)`}
                  </span>
                  {showAll ? (
                    <KeyboardArrowUpIcon sx={{ fontSize: 16 }} aria-hidden="true" />
                  ) : (
                    <KeyboardArrowDownIcon sx={{ fontSize: 16 }} aria-hidden="true" />
                  )}
                </button>

                {showAll && (
                  <div className="flex items-center gap-2 flex-wrap flex-1 justify-end">
                    {/* Search */}
                    <div className="relative min-w-[180px] max-w-[240px] flex-1 sm:flex-initial">
                      <SearchIcon
                        sx={{ fontSize: 16 }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Filter symbol or sector..."
                        aria-label="Filter stocks by symbol or sector"
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950/70 border border-white/10 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-blue-500/60"
                      />
                    </div>

                    {/* Filter Pills */}
                    <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Filter stocks">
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
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                            filter === f.id
                              ? 'bg-indigo-600/30 text-indigo-200 border border-indigo-500/40'
                              : 'bg-white/5 text-gray-400 hover:text-white border border-transparent'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {showAll && (
                <div className="mt-4">
                  <div role="status" className="sr-only">
                    {sortAnnouncement}
                  </div>
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby={tableCaptionId}
                    className="overflow-x-auto overflow-y-auto max-h-[460px] rounded-xl border border-white/5 bg-slate-950/50 custom-scrollbar"
                  >
                    <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                      <caption id={tableCaptionId} className="sr-only">
                        {activePeriodData.label} stock profit and loss contribution breakdown
                      </caption>
                      <thead className="sticky top-0 z-10 bg-slate-900/95 backdrop-blur-md border-b border-white/10">
                        <tr>
                          <SortHeader columnKey="symbol" label="Symbol" align="left" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <th
                            scope="col"
                            className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-gray-400 text-right whitespace-nowrap"
                          >
                            Qty (Start → End)
                          </th>
                          <SortHeader columnKey="startValue" label="Start Val" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <SortHeader columnKey="buysValue" label="Buys" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <SortHeader columnKey="sellsValue" label="Sells" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <SortHeader columnKey="endValue" label="End Val" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <SortHeader columnKey="pnl" label="Period P&L" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <SortHeader columnKey="returnPct" label="Return %" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                          <SortHeader columnKey="portfolioImpactPct" label="Impact" sortKey={sortKey} sortDirection={sortDirection} onSort={handleSort} />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {filteredAndSortedRows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                              No matching stocks found for this filter.
                            </td>
                          </tr>
                        ) : (
                          filteredAndSortedRows.map((row) => {
                            const badge = ACTIVITY_BADGE[row.activity];
                            const isPositive = row.pnl >= 0;
                            return (
                              <tr
                                key={row.symbol}
                                className="hover:bg-white/[0.03] transition-colors"
                              >
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => onSymbolClick?.(row.symbol)}
                                    className="text-left group focus-visible:outline-2 focus-visible:outline-blue-400 rounded"
                                  >
                                    <div className="flex items-center gap-1.5">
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
                                    </div>
                                    <div className="text-[10px] text-gray-500">
                                      {row.sector || row.marketCapCategory || 'Equity'}
                                    </div>
                                  </button>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-gray-400 whitespace-nowrap">
                                  {privacyMode
                                    ? '****'
                                    : `${formatNumber(row.startQty, 0, 2)} → ${formatNumber(row.endQty, 0, 2)}`}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-gray-300 whitespace-nowrap">
                                  {privacyMode ? '****' : formatCurrency(row.startValue, 0, 0)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-cyan-300/90 whitespace-nowrap">
                                  {privacyMode
                                    ? '****'
                                    : row.buysValue > 0
                                    ? formatCurrency(row.buysValue, 0, 0)
                                    : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-violet-300/90 whitespace-nowrap">
                                  {privacyMode
                                    ? '****'
                                    : row.sellsValue > 0
                                    ? formatCurrency(row.sellsValue, 0, 0)
                                    : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-gray-300 whitespace-nowrap">
                                  {privacyMode ? '****' : formatCurrency(row.endValue, 0, 0)}
                                </td>
                                <td
                                  className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                                    isPositive ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {formatSignedCurrency(row.pnl, privacyMode)}
                                </td>
                                <td
                                  className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                    row.returnPct >= 0 ? 'text-emerald-400/90' : 'text-rose-400/90'
                                  }`}
                                >
                                  {row.returnPct > 0 ? '+' : ''}
                                  {row.returnPct.toFixed(2)}%
                                </td>
                                <td
                                  className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                    row.portfolioImpactPct >= 0 ? 'text-emerald-400/80' : 'text-rose-400/80'
                                  }`}
                                >
                                  {row.portfolioImpactPct > 0 ? '+' : ''}
                                  {row.portfolioImpactPct.toFixed(2)}%
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
