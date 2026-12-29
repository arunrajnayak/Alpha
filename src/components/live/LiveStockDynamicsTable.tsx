'use client';

import { loadSparklines } from '@/components/live/sparklines';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { memo, useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, Flame, TrendingDown, TrendingUp } from 'lucide-react';
import { DynamicsCells, DynamicsFrame, dynamicsPanel, dynamicsColumnCount, isSortColumn, type SortColumn, type DynamicsSort } from './DynamicsFrame';
import { formatCurrency } from '@/lib/format';
import { LiveStockData, MarketStatus } from '@/app/actions/live';
import IntradaySparkline from './IntradaySparkline';
import AnimatedNumber from './AnimatedNumber';
import type { Variants } from 'motion/react';

interface LiveStockDynamicsTableProps {
  id?: string;
  holdings: LiveStockData[];
  lastRefreshed?: Date | null;
  marketStatus?: MarketStatus;
  downloading?: boolean;
  itemVariants?: Variants;
}

const sortKey = 'live.intradayDynamics.sort';

function readSort(): DynamicsSort {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sortKey) ?? 'null');
    if (isSortColumn(saved?.column) && (saved.direction === 'asc' || saved.direction === 'desc')) {
      return saved;
    }
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return { column: 'dayChangePercent', direction: 'desc' };
}

function formatVolume(vol: number | undefined): string {
  if (!vol || vol === 0) return '0';
  if (vol >= 10_000_000) return `${(vol / 10_000_000).toFixed(2)} Cr`;
  if (vol >= 100_000) return `${(vol / 100_000).toFixed(2)} L`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)} K`;
  return vol.toLocaleString('en-IN');
}

function getRecoveryChip(recLow: number) {
  if (recLow < 0.1) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-muted/80 text-muted-foreground border border-border font-semibold text-[10px]">
        At Low
      </span>
    );
  }

  let chipStyle = '';
  if (recLow >= 6.0) {
    // Exceptional reversal / surge (>= 6%)
    chipStyle = 'bg-gradient-to-r from-success/30 to-info/30 text-info-200 border border-info-text/50 font-bold shadow-sm shadow-info/20';
  } else if (recLow >= 3.5) {
    // Strong recovery (3.5% - 6%)
    chipStyle = 'bg-chart-6/25 text-chart-6-200 border border-chart-6-text/40 font-bold';
  } else if (recLow >= 1.5) {
    // Solid recovery (1.5% - 3.5%)
    chipStyle = 'bg-success/20 text-success-light border border-success/35 font-semibold';
  } else {
    // Mild recovery (< 1.5%)
    chipStyle = 'bg-success/10 text-gain/80 border border-success/20 font-medium';
  }

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono text-[11px] tabular-nums ${chipStyle}`}>
      <ArrowUp size={11} aria-hidden />
      +{recLow.toFixed(2)}%
    </span>
  );
}

function getFallFromHighChip(dropHigh: number) {
  if (Math.abs(dropHigh) <= 0.08) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-success/20 text-success-light border border-success/35 font-semibold text-[10px]">
        At High
      </span>
    );
  }

  let chipStyle = '';
  if (dropHigh <= -4.5) {
    // Severe drop from peak (<= -4.5%)
    chipStyle = 'bg-negative/25 text-negative-200 border border-negative/50 font-bold shadow-sm shadow-negative/20';
  } else if (dropHigh <= -2.5) {
    // Noticeable drop (-2.5% to -4.5%)
    chipStyle = 'bg-caution/20 text-caution-200 border border-caution/35 font-semibold';
  } else if (dropHigh <= -1.0) {
    // Moderate pullback (-1.0% to -2.5%)
    chipStyle = 'bg-warning/15 text-warning-200 border border-warning/30 font-medium';
  } else {
    // Minor pullback (>-1.0%) - holding near high
    chipStyle = 'bg-success/15 text-success-light/90 border border-success/25 font-medium';
  }

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono text-[11px] tabular-nums ${chipStyle}`}>
      <ArrowDown size={11} aria-hidden />
      {dropHigh.toFixed(2)}%
    </span>
  );
}

function getAthDistanceChip(distAth: number, ath?: number) {
  if (distAth >= -0.1) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-gradient-to-r from-notice/25 to-warning-strong/25 text-notice-light border border-notice/40 font-black text-[10px]">
        ATH
      </span>
    );
  }

  let chipStyle = '';
  if (distAth >= -3.0) {
    // Very close to ATH (< 3% away): vibrant glowing emerald
    chipStyle = 'bg-success/25 text-success-light border border-gain/40 font-bold shadow-sm shadow-success/20';
  } else if (distAth >= -6.0) {
    // Close to ATH (< 6% away): crisp emerald
    chipStyle = 'bg-success/15 text-gain border border-success/30 font-semibold';
  } else if (distAth >= -10.0) {
    // Moderately close to ATH (< 10% away): mild emerald
    chipStyle = 'bg-success/10 text-gain/80 border border-success/20 font-medium';
  } else if (distAth >= -20.0) {
    // Normal consolidation / pullback (10% to 20% away): neutral slate
    chipStyle = 'bg-muted/60 text-muted-foreground border border-border-subtle font-medium';
  } else {
    // Deep correction (> 20% away from ATH): rose red
    chipStyle = 'bg-negative/15 text-negative-text border border-negative/25 font-medium';
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-lg font-mono text-[11px] tabular-nums ${chipStyle}`}
      title={`ATH: ₹${ath?.toFixed(1) || '—'}`}
    >
      {distAth.toFixed(1)}%
    </span>
  );
}

const formatPrice = (v: number) => formatCurrency(v, 2, 2);

/**
 * Isolated dynamic "Refreshed Xs ago" counter.
 * Updating timeAgoStr every second only re-renders this badge,
 * completely isolating the 50-row dynamics table from 1-second render loops.
 */
const LiveRefreshedBadge = memo(function LiveRefreshedBadge({
  lastRefreshed,
  isMarketOpen,
}: {
  lastRefreshed?: Date | null;
  isMarketOpen: boolean;
}) {
  const [timeAgoStr, setTimeAgoStr] = useState('just now');

  useEffect(() => {
    if (!isMarketOpen) return;
    const updateTime = () => {
      if (document.hidden) return;
      if (!lastRefreshed) {
        setTimeAgoStr('just now');
        return;
      }
      const diffSec = Math.max(0, Math.floor((Date.now() - new Date(lastRefreshed).getTime()) / 1000));
      if (diffSec < 5) {
        setTimeAgoStr('just now');
      } else if (diffSec < 60) {
        setTimeAgoStr(`${diffSec}s ago`);
      } else {
        const mins = Math.floor(diffSec / 60);
        setTimeAgoStr(`${mins}m ago`);
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [isMarketOpen, lastRefreshed]);

  if (!isMarketOpen) {
    return (
      <span className="whitespace-nowrap text-xs font-medium text-muted-foreground sm:rounded-full sm:border sm:border-border sm:bg-muted/90 sm:px-2.5 sm:py-1">
        <span className="sr-only sm:not-sr-only">Market </span>Closed
      </span>
    );
  }

  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap sm:rounded-full sm:bg-muted/70 sm:border sm:border-border sm:px-3 sm:py-1 text-xs text-subtle">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gain opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-success"></span>
      </span>
      <span className="sr-only sm:not-sr-only text-muted-foreground">Refreshed</span>
      <span className="font-mono text-gain font-medium">{timeAgoStr}</span>
    </div>
  );
});

interface DynamicsTableRowProps {
  stock: LiveStockData;
  sparkPoints?: number[];
  downloading?: boolean;
}

const DynamicsTableRow = memo(function DynamicsTableRow({
  stock,
  sparkPoints,
  downloading,
}: DynamicsTableRowProps) {
  const price = stock.currentPrice || 0;
  const prevClose = stock.previousClose || price;
  const isDayPositive = stock.dayChangePercent >= 0;

  // Technical percentage metrics
  const recLow = stock.recoveryFromLowPct ?? 0;
  const dropHigh = stock.fallFromHighPct ?? 0;
  const distAth = stock.distAthPct ?? 0;
  const rvol = stock.rvol ?? 0;

  // Day Range Bar metrics (guarantee low <= price <= high)
  const low = Math.min(stock.dayLow || price, price);
  const high = Math.max(stock.dayHigh || price, price);
  const open = stock.dayOpen || prevClose;
  const rangeSpan = Math.max(0.01, high - low);
  const currentPosPct = Math.max(0, Math.min(100, ((price - low) / rangeSpan) * 100));

  // Synthesize sparkPoints with current price tick without requiring secondary state updates in the parent
  const effectiveSparkPoints = useMemo(() => {
    if (!sparkPoints || sparkPoints.length === 0) return undefined;
    if (!price) return sparkPoints;
    const last = sparkPoints[sparkPoints.length - 1];
    if (Math.abs(last - price) > 0.01) {
      return [...sparkPoints.slice(-24), price];
    }
    return sparkPoints;
  }, [sparkPoints, price]);

  const lowPct = prevClose > 0 ? ((low - prevClose) / prevClose) * 100 : 0;
  const highPct = prevClose > 0 ? ((high - prevClose) / prevClose) * 100 : 0;

  return (
    <tr
      data-motion-item
      className="hover:bg-highlight/[0.03] transition-colors group"
    >
      <DynamicsCells cells={{
        symbol: (
          <td className="py-3 px-4 sticky left-0 z-20 bg-card-alt group-hover:bg-row-hover transition-colors border-r border-border shadow-[2px_0_8px_color-mix(in_srgb,_var(--overlay)_40%,_transparent)]">
            <Link
              href={`/stock/${encodeURIComponent(stock.symbol)}`}
              className="font-bold text-foreground hover:text-primary-text hover:underline text-sm tracking-tight transition-colors"
            >
              {stock.symbol}
            </Link>
          </td>
        ),
        currentPrice: (
          <td className="py-3 px-3 text-right">
            <div className="flex flex-col items-end gap-0.5">
              <AnimatedNumber
                value={price}
                format={formatPrice}
                downloading={downloading}
                className="font-bold text-sm text-foreground"
              />
              <div
                className={`flex items-center gap-1 text-[11px] font-semibold ${
                  isDayPositive ? 'text-gain' : 'text-negative-text'
                }`}
              >
                {isDayPositive ? <TrendingUp size={12} aria-hidden /> : <TrendingDown size={12} aria-hidden />}
                <span className="tabular-nums">
                  {isDayPositive ? '+' : ''}{stock.dayChangePercent.toFixed(2)}%
                </span>
              </div>
            </div>
          </td>
        ),
        sparkline: (
          <td className="py-3 px-3">
            <div className="flex items-center justify-center w-full max-w-[100px] mx-auto">
              <IntradaySparkline
                data={effectiveSparkPoints}
                width={88}
                height={24}
                trendPositive={isDayPositive}
                uniqueId={`spark-${stock.symbol}`}
              />
            </div>
          </td>
        ),
        range: (
          <td className="py-3 px-3">
            <div
              className="flex flex-col gap-1 w-full max-w-[140px] mx-auto"
              title={`LTP: ₹${price.toFixed(1)} (${currentPosPct.toFixed(0)}% of range) | Low: ₹${low.toFixed(1)} (${Math.abs(lowPct) < 0.005 ? '0.00%' : `${lowPct > 0 ? '+' : ''}${lowPct.toFixed(2)}%`}) | High: ₹${high.toFixed(1)} (${Math.abs(highPct) < 0.005 ? '0.00%' : `${highPct > 0 ? '+' : ''}${highPct.toFixed(2)}%`}) | Open: ₹${open.toFixed(1)}`}
            >
              {/* % Range: Low % on left, High % on right */}
              <div className="flex justify-between text-[10px] font-mono px-0.5 leading-none font-medium">
                <span className={lowPct > 0.005 ? 'text-gain' : lowPct < -0.005 ? 'text-negative-text' : 'text-muted-foreground'}>
                  {Math.abs(lowPct) < 0.005 ? '0.00%' : `${lowPct > 0 ? '+' : ''}${lowPct.toFixed(2)}%`}
                </span>
                <span className={highPct > 0.005 ? 'text-gain' : highPct < -0.005 ? 'text-negative-text' : 'text-muted-foreground'}>
                  {Math.abs(highPct) < 0.005 ? '0.00%' : `${highPct > 0 ? '+' : ''}${highPct.toFixed(2)}%`}
                </span>
              </div>

              {/* Filled Bar Container */}
              <div className="w-full h-2 bg-muted/90 rounded-full relative overflow-visible border border-border-subtle">
                {/* Filled bar from Low up to current LTP */}
                <div
                  className={`h-full rounded-full motion-safe:transition-[width,background-color] duration-[var(--motion-metric)] ${
                    isDayPositive
                      ? 'bg-gradient-to-r from-success-strong/70 to-gain'
                      : 'bg-gradient-to-r from-negative-strong/70 to-negative-text'
                  }`}
                  style={{ width: `${currentPosPct}%` }}
                />

                {/* Current Price Thumb Indicator */}
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full shadow-md z-[1] border border-card-alt motion-safe:transition-[left,background-color] duration-[var(--motion-reorder)] ${
                    isDayPositive
                      ? 'bg-gain shadow-success/50'
                      : 'bg-negative-text shadow-negative/50'
                  }`}
                  style={{ left: `${currentPosPct}%` }}
                />
              </div>

              {/* Labels: Low on left, High on right */}
              <div className="flex justify-between text-[10px] text-muted-foreground font-mono px-0.5">
                <span>₹{low >= 1000 ? low.toFixed(0) : low.toFixed(1)}</span>
                <span>₹{high >= 1000 ? high.toFixed(0) : high.toFixed(1)}</span>
              </div>
            </div>
          </td>
        ),
        recoveryFromLowPct: (
          <td className="py-3 px-3 text-right">
            <div className="flex justify-end">
              {getRecoveryChip(recLow)}
            </div>
          </td>
        ),
        fallFromHighPct: (
          <td className="py-3 px-3 text-right">
            <div className="flex justify-end">
              {getFallFromHighChip(dropHigh)}
            </div>
          </td>
        ),
        distAthPct: (
          <td className="py-3 px-3 text-right">
            <div className="flex justify-end">
              {getAthDistanceChip(distAth, stock.ath)}
            </div>
          </td>
        ),
        rvol: (
          <td className="py-3 px-4 text-right">
            <div
              className="flex items-center justify-end"
              title={
                stock.avgVolume1m
                  ? `${rvol > 0 && rvol < 0.5 ? 'Low Volume (<0.5x) | ' : ''}Today: ${formatVolume(stock.todayVolume)} | 30D Avg: ${formatVolume(stock.avgVolume1m)}`
                  : undefined
              }
            >
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono font-bold text-xs tabular-nums ${
                  rvol >= 2.0
                    ? 'bg-info/20 text-info-light border border-info/40'
                    : rvol >= 1.0
                    ? 'bg-success/15 text-gain border border-success/30'
                    : rvol > 0 && rvol < 0.5
                    ? 'bg-muted/80 text-warning-light/80 border border-warning/20'
                    : 'bg-muted/60 text-muted-foreground border border-border-subtle'
                }`}
              >
                {rvol > 0 ? `${rvol.toFixed(1)}x` : '—'}
                {rvol >= 2.0 && <Flame size={12} aria-hidden className="text-warning-text" />}
              </span>
            </div>
          </td>
        ),
      }} />
    </tr>
  );
});

const LiveStockDynamicsTable = memo(function LiveStockDynamicsTable({
  id = 'intraday-dynamics',
  holdings,
  lastRefreshed,
  marketStatus = 'CLOSED',
  downloading = false,
  itemVariants,
}: LiveStockDynamicsTableProps) {
  const [{ column: sortCol, direction: sortDir }, setSort] = useState(readSort);

  const isMarketOpen = marketStatus === 'OPEN' || marketStatus === 'PRE_OPEN';
  const symbolsList = useMemo(
    () => holdings.map(h => h.symbol).filter(Boolean).sort().join(','),
    [holdings],
  );
  const { data: sparklines = {} } = useQuery({
    queryKey: ['market', 'sparklines', symbolsList],
    queryFn: ({ signal }) => loadSparklines(symbolsList, signal),
    enabled: !!symbolsList,
    staleTime: 120_000,
    gcTime: 300_000,
    refetchInterval: isMarketOpen ? 120_000 : false,
    refetchOnWindowFocus: isMarketOpen,
    retry: false,
  });

  const handleSort = (column: SortColumn) => {
    const next: DynamicsSort = {
      column,
      direction: column === sortCol && sortDir === 'desc' ? 'asc' : 'desc',
    };
    setSort(next);
    try {
      sessionStorage.setItem(sortKey, JSON.stringify(next));
    } catch {
      // The in-memory selection still applies to incoming ticks.
    }
  };

  const sortedHoldings = useMemo(() => {
    const direction = sortDir === 'asc' ? 1 : -1;
    return [...holdings].sort((a, b) => {
      if (sortCol === 'symbol') return direction * a.symbol.localeCompare(b.symbol);
      const left = a[sortCol];
      const right = b[sortCol];
      const missingLeft = !Number.isFinite(left);
      const missingRight = !Number.isFinite(right);
      if (missingLeft !== missingRight) return missingLeft ? 1 : -1;

      // The feed reorders holdings by day change. Keep ties independent of that order.
      const difference = missingLeft ? 0 : (left ?? 0) - (right ?? 0);
      return direction * difference || a.symbol.localeCompare(b.symbol);
    });
  }, [holdings, sortCol, sortDir]);

  return (
    <motion.div
      id={id}
      variants={itemVariants}
      data-motion-section
      style={{
        contentVisibility: downloading ? 'visible' : 'auto',
        containIntrinsicSize: 'auto 600px',
      }}
      className={dynamicsPanel}
    >
      <DynamicsFrame
        count={holdings.length}
        badge={<LiveRefreshedBadge lastRefreshed={lastRefreshed} isMarketOpen={isMarketOpen} />}
        sort={{ column: sortCol, direction: sortDir }}
        onSort={handleSort}
        limitHeight={!downloading && sortedHoldings.length > 10}
      >
        {sortedHoldings.length === 0 ? (
          <tr>
            <td colSpan={dynamicsColumnCount} className="py-12 text-center text-dim">
              No portfolio holdings available.
            </td>
          </tr>
        ) : (
          sortedHoldings.map((stock) => (
            <DynamicsTableRow
              key={stock.symbol}
              stock={stock}
              sparkPoints={sparklines[stock.symbol]}
              downloading={downloading}
            />
          ))
        )}
      </DynamicsFrame>
    </motion.div>
  );
});

export default LiveStockDynamicsTable;
