'use client';

import React, { useMemo, useState, useId } from 'react';
import dynamic from 'next/dynamic';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTrophy,
  faArrowTrendUp,
  faArrowTrendDown,
  faScaleBalanced,
} from '@fortawesome/free-solid-svg-icons';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { formatCurrency } from '@/lib/format';
import { useLiveData } from '@/context/LiveDataContext';
import type {
  ContributorPeriodKey,
  PeriodContributorData,
  PeriodContributorsResponse,
  PeriodStockContributor,
  StockPeriodActivity,
} from '@/lib/types';

const ProfitContributorsModal = dynamic(() => import('./ProfitContributorsModal'), {
  ssr: false,
});

interface ProfitContributorsCardProps {
  data: PeriodContributorsResponse | null | undefined;
  isLoading?: boolean;
  privacyMode?: boolean;
  onSymbolClick?: (symbol: string) => void;
}

const PERIOD_TABS: { key: ContributorPeriodKey; shortLabel: string; label: string }[] = [
  { key: 'WTD', shortLabel: 'WTD', label: 'Week to Date' },
  { key: '7D', shortLabel: 'Last 7D', label: 'Last 7 Days (Today + last 6 days when live)' },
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

const LEADERBOARD_LIMIT = 6;

function formatUnsignedCompactINR(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `₹${(abs / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `₹${(abs / 100_000).toFixed(2)}L`;
  if (abs >= 1_000) return `₹${(abs / 1_000).toFixed(1)}K`;
  return `₹${Math.round(abs)}`;
}

function formatCompactINR(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const sign = value > 0.5 ? '+' : value < -0.5 ? '-' : '';
  return `${sign}${formatUnsignedCompactINR(value, false)}`;
}

function formatSignedCurrency(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const sign = value > 0.5 ? '+' : value < -0.5 ? '-' : '';
  return `${sign}${formatCurrency(Math.abs(value), 0, 0)}`;
}

function round2(n: number): number {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

const LeaderboardColumn = React.memo(function LeaderboardColumn({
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
          {privacyMode ? '****' : formatSignedCurrency(totalSideAmount, false)}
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
});

export default function ProfitContributorsCard({
  data,
  isLoading = false,
  privacyMode = false,
  onSymbolClick,
}: ProfitContributorsCardProps) {
  const { data: liveContextData } = useLiveData();
  const [selectedPeriod, setSelectedPeriod] = useState<ContributorPeriodKey>('30D');
  const [modalOpen, setModalOpen] = useState(false);
  const headingId = useId();

  // Only index live holdings when market stream is active
  const livePriceBySymbol = useMemo(() => {
    if (
      !data?.isLive ||
      !liveContextData ||
      (liveContextData.marketStatus !== 'OPEN' && liveContextData.marketStatus !== 'PRE_OPEN') ||
      liveContextData.allHoldings.length === 0
    ) {
      return null;
    }
    const map = new Map<string, number>();
    for (const h of liveContextData.allHoldings) {
      if (h.currentPrice > 0) map.set(h.symbol, h.currentPrice);
    }
    return map.size > 0 ? map : null;
  }, [data?.isLive, liveContextData]);

  // Merge live WebSocket prices onto the selected period's active holdings when live
  const activePeriodData: PeriodContributorData | null = useMemo(() => {
    if (!data) return null;
    const base = data.periods[selectedPeriod];
    if (!base || !livePriceBySymbol) return base ?? null;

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
  }, [data, selectedPeriod, livePriceBySymbol]);

  const { topWinners, topLosers } = useMemo(() => {
    if (!activePeriodData) return { topWinners: [], topLosers: [] };
    // Contributors are sorted descending by pnl; pick top winners from start and losers from end
    const contributors = activePeriodData.contributors;
    const topWinners: PeriodStockContributor[] = [];
    for (let i = 0; i < contributors.length && topWinners.length < LEADERBOARD_LIMIT; i++) {
      if (contributors[i].pnl > 0.005) topWinners.push(contributors[i]);
      else break;
    }
    const topLosers: PeriodStockContributor[] = [];
    for (let i = contributors.length - 1; i >= 0 && topLosers.length < LEADERBOARD_LIMIT; i--) {
      if (contributors[i].pnl < -0.005) topLosers.push(contributors[i]);
      else break;
    }
    return { topWinners, topLosers };
  }, [activePeriodData]);

  const handlePeriodChange = (
    _event: React.MouseEvent<HTMLElement>,
    newPeriod: ContributorPeriodKey | null
  ) => {
    if (newPeriod !== null) {
      setSelectedPeriod(newPeriod);
    }
  };

  if (isLoading && !data) {
    return (
      <div className="glass-card p-6 animate-pulse">
        <div className="flex flex-col md:flex-row justify-between gap-4 mb-6">
          <div className="h-8 w-64 bg-slate-800/60 rounded-xl" />
          <div className="h-8 w-96 max-w-full bg-slate-800/60 rounded-lg" />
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

  return (
    <section aria-labelledby={headingId} className="glass-card p-5 md:p-6 flex flex-col gap-5">
      {/* Header + Period ToggleButtonGroup (matching dashboard charts) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-500/5 flex items-center justify-center flex-shrink-0">
            <FontAwesomeIcon icon={faTrophy} className="text-amber-400 text-lg" aria-hidden="true" />
          </div>
          <h3 id={headingId} className="text-xs font-bold text-gray-400 uppercase tracking-wider">
            Profit &amp; Loss Contributors
          </h3>
          {data.isLive && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open' : 'Live'}
            </span>
          )}
        </div>

        <div className="overflow-x-auto max-w-full">
          <ToggleButtonGroup
            value={selectedPeriod}
            exclusive
            onChange={handlePeriodChange}
            size="small"
            aria-label="Contribution time period"
            sx={{
              height: '32px',
              backgroundColor: 'rgba(15, 23, 42, 0.4)',
              '& .MuiToggleButton-root': {
                color: '#9ca3af',
                border: '1px solid rgba(255,255,255,0.1)',
                fontSize: '0.7rem',
                fontWeight: 600,
                padding: '0 12px',
                textTransform: 'none',
                whiteSpace: 'nowrap',
                '&.Mui-selected': {
                  backgroundColor: 'rgba(245, 158, 11, 0.2)',
                  color: '#f59e0b',
                  borderColor: 'rgba(245, 158, 11, 0.4)',
                  '&:hover': {
                    backgroundColor: 'rgba(245, 158, 11, 0.3)',
                  },
                },
                '&:hover': {
                  backgroundColor: 'rgba(255,255,255,0.05)',
                },
                '&.Mui-focusVisible': {
                  outline: 'none !important',
                  boxShadow: 'none !important',
                },
                '&:focus': {
                  outline: 'none !important',
                  boxShadow: 'none !important',
                },
              },
            }}
          >
            {PERIOD_TABS.map((tab) => (
              <ToggleButton key={tab.key} value={tab.key} title={tab.label}>
                {tab.shortLabel}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      </div>

      {/* Period Body */}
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
                <span className={activePeriodData.totalBuys > 0.5 ? 'text-cyan-300' : 'text-gray-400'}>
                  {privacyMode
                    ? '****'
                    : `${activePeriodData.totalBuys > 0.5 ? '+' : ''}${formatUnsignedCompactINR(activePeriodData.totalBuys, false)}`}
                </span>
                <span className="text-gray-600">/</span>
                <span className={activePeriodData.totalSells > 0.5 ? 'text-violet-300' : 'text-gray-400'}>
                  {privacyMode
                    ? '****'
                    : `${activePeriodData.totalSells > 0.5 ? '-' : ''}${formatUnsignedCompactINR(activePeriodData.totalSells, false)}`}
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

          {/* Modal Trigger */}
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <span>View full breakdown ({activePeriodData.contributors.length} stocks)</span>
              <OpenInNewIcon sx={{ fontSize: 14 }} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {modalOpen && (
        <ProfitContributorsModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          periodData={activePeriodData}
          privacyMode={privacyMode}
          onSymbolClick={onSymbolClick}
        />
      )}
    </section>
  );
}
