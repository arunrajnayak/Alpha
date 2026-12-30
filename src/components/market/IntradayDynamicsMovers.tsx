'use client';

import { timings } from '@/lib/ui-motion';
import Link from 'next/link';
import { MOVER_CAP_LABEL } from '@/lib/market-movers';
import { memo, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUp,
  faArrowDown,
  faArrowTrendUp,
  faArrowTrendDown,
} from '@fortawesome/free-solid-svg-icons';
import type { IntradayMoverItem } from '@/app/actions/market-breadth';

interface IntradayDynamicsMoversProps {
  topRecoveries?: IntradayMoverItem[];
  topFallers?: IntradayMoverItem[];
  loading?: boolean;
}

const itemVariants = {
  hidden: { opacity: 0, x: -10 },
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * timings.stagger, duration: timings.panel },
  }),
};

function formatRangeBound(val: number): string {
  if (!val || val <= 0) return '-';
  if (val >= 1000) return `₹${val.toFixed(0)}`;
  return `₹${val.toFixed(1)}`;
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
    chipStyle =
      'bg-gradient-to-r from-success/30 to-info/30 text-info-200 border border-info-text/50 font-bold shadow-sm shadow-info/20';
  } else if (recLow >= 3.5) {
    chipStyle = 'bg-chart-6/25 text-chart-6-200 border border-chart-6-text/40 font-bold';
  } else if (recLow >= 1.5) {
    chipStyle = 'bg-success/20 text-success-light border border-success/35 font-semibold';
  } else {
    chipStyle = 'bg-success/10 text-gain/80 border border-success/20 font-medium';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono text-[11px] tabular-nums ${chipStyle}`}
    >
      <FontAwesomeIcon icon={faArrowUp} className="text-[9px]" />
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
    chipStyle =
      'bg-negative/25 text-negative-200 border border-negative/50 font-bold shadow-sm shadow-negative/20';
  } else if (dropHigh <= -2.5) {
    chipStyle = 'bg-caution/20 text-caution-200 border border-caution/35 font-semibold';
  } else if (dropHigh <= -1.0) {
    chipStyle = 'bg-warning/15 text-warning-200 border border-warning/30 font-medium';
  } else {
    chipStyle = 'bg-success/15 text-success-light/90 border border-success/25 font-medium';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-mono text-[11px] tabular-nums ${chipStyle}`}
    >
      <FontAwesomeIcon icon={faArrowDown} className="text-[9px]" />
      {dropHigh.toFixed(2)}%
    </span>
  );
}

function DynamicMoverRow({
  stock,
  index,
  type,
}: {
  stock: IntradayMoverItem;
  index: number;
  type: 'recovery' | 'fall';
}) {
  const isRecovery = type === 'recovery';
  const price = stock.lastPrice;
  const isDayPositive = stock.changePercent >= 0;

  // Day Range metrics
  const low = Math.min(stock.dayLow || price, price);
  const high = Math.max(stock.dayHigh || price, price);
  const rangeSpan = Math.max(0.01, high - low);
  const currentPosPct = Math.max(0, Math.min(100, ((price - low) / rangeSpan) * 100));
  const prevClose = price / (1 + (stock.changePercent || 0) / 100);
  const lowPct = prevClose > 0 ? ((low - prevClose) / prevClose) * 100 : 0;
  const highPct = prevClose > 0 ? ((high - prevClose) / prevClose) * 100 : 0;

  return (
    <motion.div
      layout
      className="grid grid-cols-[105px_1fr_85px] sm:grid-cols-[135px_1fr_95px] items-center gap-2 sm:gap-4 py-2.5 px-2 sm:px-3 rounded-xl hover:bg-highlight/[0.03] transition-colors"
      variants={itemVariants}
      initial="hidden"
      animate="visible"
      exit="hidden"
      custom={index}
      title={
        stock.marketCap
          ? `${stock.symbol} • Mcap: ₹${Math.round(stock.marketCap).toLocaleString('en-IN')} Cr\nLTP: ₹${price.toFixed(2)} | Low: ₹${low.toFixed(2)} | High: ₹${high.toFixed(2)} | Day Change: ${isDayPositive ? '+' : ''}${stock.changePercent.toFixed(2)}%`
          : `LTP: ₹${price.toFixed(2)} | Low: ₹${low.toFixed(2)} | High: ₹${high.toFixed(2)}`
      }
    >
      {/* Column 1: Rank, Stock Symbol & Day Change % */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <span className="text-xs font-mono font-medium text-dim w-4 sm:w-5 text-right shrink-0">
          {index + 1}
        </span>
        <div className="flex flex-col min-w-0">
          <Link
            href={`/stock/${encodeURIComponent(stock.symbol)}`}
            className="font-semibold text-sm text-foreground hover:text-primary-text hover:underline truncate tracking-tight transition-colors"
          >
            {stock.symbol}
          </Link>
          <span
            className={`text-[10px] font-mono font-medium leading-tight flex items-center gap-0.5 ${
              isDayPositive ? 'text-gain' : 'text-negative-text'
            }`}
          >
            <FontAwesomeIcon
              icon={isDayPositive ? faArrowTrendUp : faArrowTrendDown}
              className="text-[8px]"
            />
            {isDayPositive ? '+' : ''}
            {stock.changePercent.toFixed(2)}%
          </span>
        </div>
      </div>

      {/* Column 2: Day Range Bar (Uniformly aligned across all rows) */}
      <div
        className="flex flex-col gap-1 w-full max-w-[200px] sm:max-w-[260px] mx-auto px-1 sm:px-2"
        title={`LTP: ₹${price.toFixed(2)} (${currentPosPct.toFixed(0)}% of range) | Low: ₹${low.toFixed(2)} (${Math.abs(lowPct) < 0.005 ? '0.00%' : `${lowPct > 0 ? '+' : ''}${lowPct.toFixed(2)}%`}) | High: ₹${high.toFixed(2)} (${Math.abs(highPct) < 0.005 ? '0.00%' : `${highPct > 0 ? '+' : ''}${highPct.toFixed(2)}%`})`}
      >
        <div className="flex justify-between text-[10px] font-mono leading-none px-0.5 font-medium">
          <span className={lowPct > 0.005 ? 'text-gain' : lowPct < -0.005 ? 'text-negative-text' : 'text-muted-foreground'}>
            {Math.abs(lowPct) < 0.005 ? '0.00%' : `${lowPct > 0 ? '+' : ''}${lowPct.toFixed(2)}%`}
          </span>
          <span className={highPct > 0.005 ? 'text-gain' : highPct < -0.005 ? 'text-negative-text' : 'text-muted-foreground'}>
            {Math.abs(highPct) < 0.005 ? '0.00%' : `${highPct > 0 ? '+' : ''}${highPct.toFixed(2)}%`}
          </span>
        </div>
        <div className="w-full h-1.5 bg-muted/90 rounded-full relative overflow-visible border border-border-subtle">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isDayPositive
                ? 'bg-gradient-to-r from-success-strong/70 to-gain'
                : 'bg-gradient-to-r from-negative-strong/70 to-negative-text'
            }`}
            style={{ width: `${currentPosPct}%` }}
          />
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-card-alt shadow-sm transition-all duration-300 ${
              isDayPositive ? 'bg-gain shadow-success/50' : 'bg-negative-text shadow-negative/50'
            }`}
            style={{ left: `${currentPosPct}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] text-muted-foreground font-mono leading-none px-0.5">
          <span>{formatRangeBound(low)}</span>
          <span>{formatRangeBound(high)}</span>
        </div>
      </div>

      {/* Column 3: Dynamic Metric Chip */}
      <div className="flex justify-end shrink-0">
        {isRecovery
          ? getRecoveryChip(stock.recoveryFromLowPct)
          : getFallFromHighChip(stock.fallFromHighPct)}
      </div>
    </motion.div>
  );
}

function SkeletonCard({
  title,
  type,
}: {
  title: string;
  type: 'recovery' | 'fall';
}) {
  const isRecovery = type === 'recovery';
  return (
    <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl animate-pulse">
      <div className="flex items-center justify-between border-b border-border-subtle pb-2.5 sm:pb-3 mb-2.5 sm:mb-3">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div
            className={`w-2.5 h-2.5 rounded-full ${
              isRecovery ? 'bg-success/50' : 'bg-negative/50'
            }`}
          />
          <h3 className="text-sm md:text-base font-semibold text-subtle">{title}</h3>
          <span className="text-[10px] font-medium text-dim bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
            {MOVER_CAP_LABEL}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-[105px_1fr_85px] sm:grid-cols-[135px_1fr_95px] items-center gap-2 sm:gap-4 text-[11px] font-semibold uppercase tracking-wider text-disabled px-2 sm:px-3 pb-2 border-b border-border-subtle">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <span className="w-4 sm:w-5 text-right">#</span>
          <span>Stock</span>
        </div>
        <span className="text-center">Day Range</span>
        <span className="text-right">
          {isRecovery ? 'From Low' : 'From High'}
        </span>
      </div>
      <div className="divide-y divide-highlight/[0.03] mt-1">
        {[...Array(5)].map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-[105px_1fr_85px] sm:grid-cols-[135px_1fr_95px] items-center gap-2 sm:gap-4 py-2.5 px-2 sm:px-3"
          >
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="w-4 sm:w-5 h-3 bg-muted/60 rounded" />
              <div className="w-16 h-4 bg-muted/60 rounded" />
            </div>
            <div className="w-full max-w-[200px] sm:max-w-[260px] mx-auto h-3 bg-muted/40 rounded" />
            <div className="flex justify-end">
              <div className="w-16 h-6 bg-muted/60 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default memo(function IntradayDynamicsMovers({
  topRecoveries = [],
  topFallers = [],
  loading = false,
}: IntradayDynamicsMoversProps) {
  // Deduplicate items by symbol
  const uniqueRecoveries = useMemo(() => {
    const seen = new Set<string>();
    return (topRecoveries || []).filter((stock) => {
      if (!stock.symbol || seen.has(stock.symbol)) return false;
      seen.add(stock.symbol);
      return true;
    });
  }, [topRecoveries]);

  const uniqueFallers = useMemo(() => {
    const seen = new Set<string>();
    return (topFallers || []).filter((stock) => {
      if (!stock.symbol || seen.has(stock.symbol)) return false;
      seen.add(stock.symbol);
      return true;
    });
  }, [topFallers]);

  if (loading && uniqueRecoveries.length === 0 && uniqueFallers.length === 0) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 md:gap-5">
        <SkeletonCard title="Top 5 Up from Day Low" type="recovery" />
        <SkeletonCard title="Top 5 Fallen from Day High" type="fall" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 md:gap-5">
      {/* Card 1: Top 5 Up from Day Low */}
      <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl">
        <div className="flex items-center justify-between border-b border-border-subtle pb-2.5 sm:pb-3 mb-2.5 sm:mb-3">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-success shadow-[0_0_8px_color-mix(in_srgb,_var(--success)_80%,_transparent)]" />
            <h3 className="text-sm md:text-base font-semibold text-foreground">
              Top 5 Up from Day Low
            </h3>
            <span className="text-[10px] font-medium text-muted-foreground bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
              {MOVER_CAP_LABEL}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-[105px_1fr_85px] sm:grid-cols-[135px_1fr_95px] items-center gap-2 sm:gap-4 text-[11px] font-semibold uppercase tracking-wider text-dim px-2 sm:px-3 pb-2 border-b border-border-subtle">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <span className="w-4 sm:w-5 text-right">#</span>
            <span>Stock</span>
          </div>
          <span className="text-center text-dim">Day Range</span>
          <span className="text-right">From Low</span>
        </div>
        <div className="divide-y divide-highlight/[0.03] mt-1">
          <AnimatePresence mode="popLayout">
            {uniqueRecoveries.slice(0, 5).map((stock, i) => (
              <DynamicMoverRow
                key={`${stock.symbol}-rec`}
                stock={stock}
                index={i}
                type="recovery"
              />
            ))}
          </AnimatePresence>
          {uniqueRecoveries.length === 0 && (
            <p className="text-dim text-sm py-6 text-center">No stocks recovering from low</p>
          )}
        </div>
      </div>

      {/* Card 2: Top 5 Fallen from Day High */}
      <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl">
        <div className="flex items-center justify-between border-b border-border-subtle pb-2.5 sm:pb-3 mb-2.5 sm:mb-3">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-negative shadow-[0_0_8px_color-mix(in_srgb,_var(--negative)_80%,_transparent)]" />
            <h3 className="text-sm md:text-base font-semibold text-foreground">
              Top 5 Fallen from Day High
            </h3>
            <span className="text-[10px] font-medium text-muted-foreground bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
              {MOVER_CAP_LABEL}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-[105px_1fr_85px] sm:grid-cols-[135px_1fr_95px] items-center gap-2 sm:gap-4 text-[11px] font-semibold uppercase tracking-wider text-dim px-2 sm:px-3 pb-2 border-b border-border-subtle">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <span className="w-4 sm:w-5 text-right">#</span>
            <span>Stock</span>
          </div>
          <span className="text-center text-dim">Day Range</span>
          <span className="text-right">From High</span>
        </div>
        <div className="divide-y divide-highlight/[0.03] mt-1">
          <AnimatePresence mode="popLayout">
            {uniqueFallers.slice(0, 5).map((stock, i) => (
              <DynamicMoverRow
                key={`${stock.symbol}-fall`}
                stock={stock}
                index={i}
                type="fall"
              />
            ))}
          </AnimatePresence>
          {uniqueFallers.length === 0 && (
            <p className="text-dim text-sm py-6 text-center">No stocks fallen from high</p>
          )}
        </div>
      </div>
    </div>
  );
});
