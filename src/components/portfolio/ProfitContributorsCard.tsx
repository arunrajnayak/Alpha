'use client';

import { SegmentedControl } from '@/components/ui/SegmentedControl';
import React, { useMemo, useState, useId } from 'react';
import dynamic from 'next/dynamic';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTrophy,
  faArrowTrendUp,
  faArrowTrendDown,
  faScaleBalanced,
} from '@fortawesome/free-solid-svg-icons';
import { ToggleButton } from '@mui/material';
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

const LEADERBOARD_LIMIT = 6;

function formatUnsignedCompactINR(value: number, privacyMode: boolean): string {
  if (privacyMode) return '****';
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `₹${(abs / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `₹${(abs / 100_000).toFixed(2)}L`;
  if (abs >= 1_000) return `₹${(abs / 1_000).toFixed(1)}K`;
  return `₹${Math.round(abs)}`;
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
    <div className="bg-inset/40 rounded-xl border border-border-subtle overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between bg-highlight/[0.02]">
        <div className="flex items-center gap-2">
          <FontAwesomeIcon
            icon={isGain ? faArrowTrendUp : faArrowTrendDown}
            className={isGain ? 'text-gain text-sm' : 'text-negative-text text-sm'}
            aria-hidden="true"
          />
          <h4 className={`text-sm font-semibold ${isGain ? 'text-success-light' : 'text-negative-light'}`}>
            {title}
          </h4>
        </div>
        {!privacyMode && (
          <span className="text-xs font-mono font-semibold tabular-nums text-muted-foreground">
            {formatSignedCurrency(totalSideAmount, false)}
          </span>
        )}
      </div>

      <div className="p-2.5 flex-1">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-dim text-center">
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
                    className="w-full text-left relative rounded-lg px-3 py-2 hover:bg-highlight/[0.04] focus-visible:outline-2 focus-visible:outline-primary-text transition-colors group overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                        isGain ? 'bg-success/[0.09]' : 'bg-negative/[0.09]'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />

                    <div className="relative flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center flex-shrink-0 ${
                            isGain
                              ? 'bg-success/20 text-success-light'
                              : 'bg-negative/20 text-negative-light'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm text-foreground group-hover:text-primary-light transition-colors truncate">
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
                          <div className="text-[11px] text-dim truncate">
                            {sharePct.toFixed(1)}% of {isGain ? 'gains' : 'losses'}
                          </div>
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        {!privacyMode && (
                          <div
                            className={`text-sm font-bold font-mono tabular-nums ${
                              isGain ? 'text-gain' : 'text-negative-text'
                            }`}
                          >
                            {formatSignedCurrency(stock.pnl, false)}
                          </div>
                        )}
                        <div className={`${privacyMode ? 'text-sm font-bold ' + (isGain ? 'text-gain' : 'text-negative-text') : 'text-[11px] text-muted-foreground'} font-mono tabular-nums`}>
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
          <div className="h-8 w-64 bg-muted/60 rounded-xl" />
          <div className="h-8 w-96 max-w-full bg-muted/60 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-20 bg-muted/50 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-72 bg-muted/40 rounded-xl" />
          <div className="h-72 bg-muted/40 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!data || !activePeriodData) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="glass-card panel-body flex flex-col gap-5">
      {/* Header and period selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-warning/20 to-warning/5 flex items-center justify-center flex-shrink-0">
            <FontAwesomeIcon icon={faTrophy} className="text-warning-text text-lg" aria-hidden="true" />
          </div>
          <h3 id={headingId} className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
            Profit &amp; Loss Contributors
          </h3>
          {data.isLive && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-success/15 text-success-light border border-success/30">
              <span className="w-1.5 h-1.5 rounded-full bg-gain animate-pulse" />
              {data.marketStatus === 'PRE_OPEN' ? 'Pre-Open' : 'Live'}
            </span>
          )}
        </div>

        <div className="overflow-x-auto scroll-fade-x scroll-fade-[12px] max-w-full">
          <SegmentedControl
            value={selectedPeriod}
            exclusive
            onChange={handlePeriodChange}
            size="small"
            aria-label="Contribution time period"
          >
            {PERIOD_TABS.map((tab) => (
              <ToggleButton key={tab.key} value={tab.key} title={tab.label}>
                {tab.shortLabel}
              </ToggleButton>
            ))}
          </SegmentedControl>
        </div>
      </div>

      {/* Period Body */}
      {!activePeriodData.hasData ? (
        <div className="rounded-xl border border-border-subtle bg-inset/40 py-10 px-4 text-center">
          <FontAwesomeIcon icon={faScaleBalanced} className="text-3xl text-disabled mb-3" aria-hidden="true" />
          <p className="text-sm font-medium text-subtle">
            No trading activity or price movement recorded for {activePeriodData.label} yet.
          </p>
          <p className="text-xs text-dim mt-1">
            Data will appear automatically once the session opens or trades are recorded.
          </p>
        </div>
      ) : (
        <>
          {/* Summary Metrics Strip */}
          <div className={`grid grid-cols-1 ${privacyMode ? 'sm:grid-cols-1' : 'sm:grid-cols-3'} gap-3`}>
            {!privacyMode && (
              <div className="rounded-xl bg-inset/40 border border-border-subtle p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Net Period P&amp;L
                </div>
                <div
                  className={`text-lg md:text-xl font-bold font-mono tabular-nums mt-1 ${
                    activePeriodData.totalPnl >= 0 ? 'text-gain' : 'text-negative-text'
                  }`}
                >
                  {formatSignedCurrency(activePeriodData.totalPnl, false)}
                </div>
                <div className="text-[11px] text-dim mt-0.5">
                  Across {activePeriodData.contributors.length} stocks
                </div>
              </div>
            )}

            <div className="rounded-xl bg-inset/40 border border-border-subtle p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Gainers vs Losers
              </div>
              <div className="text-lg md:text-xl font-bold font-mono tabular-nums mt-1 flex items-baseline gap-1.5">
                <span className="text-gain">{activePeriodData.gainersCount}</span>
                <span className="text-xs font-normal text-dim">vs</span>
                <span className="text-negative-text">{activePeriodData.losersCount}</span>
              </div>
              {(() => {
                const totalBreadth = activePeriodData.gainersCount + activePeriodData.losersCount;
                const gainPct = totalBreadth > 0 ? (activePeriodData.gainersCount / totalBreadth) * 100 : 0;
                return (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-negative/30 overflow-hidden">
                      <div
                        className="h-full bg-gain transition-all duration-300"
                        style={{ width: `${gainPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                      {totalBreadth > 0 ? `${Math.round(gainPct)}%` : '—'}
                    </span>
                  </div>
                );
              })()}
            </div>

            {!privacyMode && (
              <div className="rounded-xl bg-inset/40 border border-border-subtle p-3.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Entries &amp; Exits
                </div>
                <div className="text-sm font-semibold font-mono tabular-nums text-foreground mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className={activePeriodData.totalBuys > 0.5 ? 'text-info-light' : 'text-muted-foreground'}>
                    {`${activePeriodData.totalBuys > 0.5 ? '+' : ''}${formatUnsignedCompactINR(activePeriodData.totalBuys, false)}`}
                  </span>
                  <span className="text-disabled">/</span>
                  <span className={activePeriodData.totalSells > 0.5 ? 'text-brand-highlight-light' : 'text-muted-foreground'}>
                    {`${activePeriodData.totalSells > 0.5 ? '-' : ''}${formatUnsignedCompactINR(activePeriodData.totalSells, false)}`}
                  </span>
                </div>
                <div className="text-[11px] text-dim mt-1">
                  Bought / Sold in period
                </div>
              </div>
            )}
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-glass-fill hover:bg-highlight/10 text-foreground border border-border transition-colors focus-visible:outline-2 focus-visible:outline-warning-text"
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
