'use client';

import Link from 'next/link';
import { MOVER_CAP_LABEL } from '@/lib/market-movers';
import { memo, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export interface TopMoverItem {
  symbol: string;
  changePercent: number;
  lastPrice: number;
  marketCap?: number;
}

interface TopMoversProps {
  topGainers?: TopMoverItem[];
  topLosers?: TopMoverItem[];
  loading?: boolean;
}

const itemVariants = {
  hidden: { opacity: 0, x: -10 },
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * 0.02, duration: 0.25 },
  }),
};

function formatPrice(price: number): string {
  if (!price || price <= 0) return '-';
  return `₹${price.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function MoverRow({
  stock,
  index,
  type,
}: {
  stock: TopMoverItem;
  index: number;
  type: 'gain' | 'loss';
}) {
  const isGain = type === 'gain';
  return (
    <motion.div
      layout
      className="flex items-center justify-between py-2 px-2 sm:px-3 rounded-xl hover:bg-highlight/[0.03] transition-colors"
      variants={itemVariants}
      initial="hidden"
      animate="visible"
      exit="hidden"
      custom={index}
      title={
        stock.marketCap
          ? `${stock.symbol} • Mcap: ₹${Math.round(stock.marketCap).toLocaleString('en-IN')} Cr`
          : undefined
      }
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <span className="text-xs font-mono font-medium text-dim w-4 sm:w-5 text-right shrink-0">
          {index + 1}
        </span>
        <Link
          href={`/stock/${encodeURIComponent(stock.symbol)}`}
          className="flex min-w-0 flex-col justify-center font-semibold text-sm text-foreground hover:text-primary-text hover:underline tracking-tight transition-colors"
        >
          <span className="truncate">{stock.symbol}</span>
        </Link>
      </div>
      <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
        <span className="text-xs font-mono text-muted-foreground tabular-nums">
          {formatPrice(stock.lastPrice)}
        </span>
        <span
          className={`text-xs font-bold font-mono px-2 sm:px-2.5 py-0.5 rounded-md min-w-[62px] sm:min-w-[70px] text-right ${
            isGain
              ? 'text-gain bg-success/10 border border-success/20'
              : 'text-negative-text bg-negative/10 border border-negative/20'
          }`}
        >
          {isGain ? '+' : ''}{stock.changePercent.toFixed(2)}%
        </span>
      </div>
    </motion.div>
  );
}

function SkeletonCard({ title, type }: { title: string; type: 'gain' | 'loss' }) {
  const isGain = type === 'gain';
  return (
    <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl animate-pulse">
      <div className="flex items-center justify-between border-b border-border-subtle pb-2.5 sm:pb-3 mb-2.5 sm:mb-3">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div
            className={`w-2.5 h-2.5 rounded-full ${
              isGain ? 'bg-success/50' : 'bg-negative/50'
            }`}
          />
          <h3 className="text-sm md:text-base font-semibold text-subtle">{title}</h3>
          <span className="text-[10px] font-medium text-dim bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
            {MOVER_CAP_LABEL}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-disabled px-2 sm:px-3 pb-2 border-b border-border-subtle">
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="w-4 sm:w-5 text-right">#</span>
          <span>Stock</span>
        </div>
        <div className="flex items-center gap-2.5 sm:gap-4">
          <span className="text-right">Price</span>
          <span className="w-[62px] sm:w-[70px] text-right">Change</span>
        </div>
      </div>
      <div className="divide-y divide-highlight/[0.03] mt-1">
        {[...Array(10)].map((_, i) => (
          <div key={i} className="flex items-center justify-between py-2 px-2 sm:px-3">
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="w-4 sm:w-5 h-3 bg-muted/60 rounded" />
              <div className="w-20 h-4 bg-muted/60 rounded" />
            </div>
            <div className="flex items-center gap-2.5 sm:gap-4">
              <div className="w-14 h-3.5 bg-muted/40 rounded" />
              <div className="w-16 h-[22px] bg-muted/60 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default memo(function TopMovers({
  topGainers = [],
  topLosers = [],
  loading = false,
}: TopMoversProps) {
  // Deduplicate gainers/losers by symbol to prevent any duplicate key errors in AnimatePresence
  const uniqueGainers = useMemo(() => {
    const seen = new Set<string>();
    return (topGainers || []).filter(stock => {
      if (!stock.symbol || seen.has(stock.symbol)) return false;
      seen.add(stock.symbol);
      return true;
    });
  }, [topGainers]);

  const uniqueLosers = useMemo(() => {
    const seen = new Set<string>();
    return (topLosers || []).filter(stock => {
      if (!stock.symbol || seen.has(stock.symbol)) return false;
      seen.add(stock.symbol);
      return true;
    });
  }, [topLosers]);

  if (loading && uniqueGainers.length === 0 && uniqueLosers.length === 0) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 md:gap-5">
        <SkeletonCard title="Top 10 Gainers" type="gain" />
        <SkeletonCard title="Top 10 Losers" type="loss" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 md:gap-5">
      {/* Top 10 Gainers */}
      <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl">
        <div className="flex items-center justify-between border-b border-border-subtle pb-2.5 sm:pb-3 mb-2.5 sm:mb-3">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-success shadow-[0_0_8px_color-mix(in_srgb,_var(--success)_80%,_transparent)]" />
            <h3 className="text-sm md:text-base font-semibold text-foreground">Top 10 Gainers</h3>
            <span className="text-[10px] font-medium text-muted-foreground bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
              {MOVER_CAP_LABEL}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-dim px-2 sm:px-3 pb-2 border-b border-border-subtle">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="w-4 sm:w-5 text-right">#</span>
            <span>Stock</span>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-4">
            <span className="text-right">Price</span>
            <span className="w-[62px] sm:w-[70px] text-right">Change</span>
          </div>
        </div>
        <div className="divide-y divide-highlight/[0.03] mt-1">
          <AnimatePresence mode="popLayout">
            {uniqueGainers.slice(0, 10).map((stock, i) => (
              <MoverRow key={`${stock.symbol}-gain`} stock={stock} index={i} type="gain" />
            ))}
          </AnimatePresence>
          {uniqueGainers.length === 0 && (
            <p className="text-dim text-sm py-6 text-center">No gainers</p>
          )}
        </div>
      </div>

      {/* Top 10 Losers */}
      <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl">
        <div className="flex items-center justify-between border-b border-border-subtle pb-2.5 sm:pb-3 mb-2.5 sm:mb-3">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-negative shadow-[0_0_8px_color-mix(in_srgb,_var(--negative)_80%,_transparent)]" />
            <h3 className="text-sm md:text-base font-semibold text-foreground">Top 10 Losers</h3>
            <span className="text-[10px] font-medium text-muted-foreground bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
              {MOVER_CAP_LABEL}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-dim px-2 sm:px-3 pb-2 border-b border-border-subtle">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="w-4 sm:w-5 text-right">#</span>
            <span>Stock</span>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-4">
            <span className="text-right">Price</span>
            <span className="w-[62px] sm:w-[70px] text-right">Change</span>
          </div>
        </div>
        <div className="divide-y divide-highlight/[0.03] mt-1">
          <AnimatePresence mode="popLayout">
            {uniqueLosers.slice(0, 10).map((stock, i) => (
              <MoverRow key={`${stock.symbol}-loss`} stock={stock} index={i} type="loss" />
            ))}
          </AnimatePresence>
          {uniqueLosers.length === 0 && (
            <p className="text-dim text-sm py-6 text-center">No losers</p>
          )}
        </div>
      </div>
    </div>
  );
});
