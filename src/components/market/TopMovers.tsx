'use client';

import { ViewportCard } from '@/components/ui/CardReveals';
import { cardContentVariants } from '@/lib/ui-motion';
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

function formatPrice(price: number): string {
  if (!price || price <= 0) return '-';
  return `₹${price.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const moverGrid = 'grid grid-cols-[1rem_minmax(0,1fr)_auto_4rem] items-center gap-1.5 sm:grid-cols-[1.25rem_minmax(0,1fr)_auto_4.75rem] sm:gap-3 sm:px-3';
const moverRow = `${moverGrid} max-md:min-h-[45px] md:min-h-11 md:pointer-fine:min-h-0 md:pointer-fine:py-2`;

function MoverHeader({ type }: { type: 'gain' | 'loss' }) {
  const isGain = type === 'gain';
  return (
    <>
      <div className="flex items-center gap-2 mb-2 sm:gap-2.5 sm:pb-3 sm:mb-3 sm:border-b border-border-subtle">
        <div
          className={`size-2.5 rounded-full ${isGain
            ? 'bg-success shadow-[0_0_8px_color-mix(in_srgb,_var(--success)_80%,_transparent)]'
            : 'bg-negative shadow-[0_0_8px_color-mix(in_srgb,_var(--negative)_80%,_transparent)]'
          }`}
        />
        <h3 className="text-sm md:text-base font-semibold text-foreground">
          {isGain ? 'Top 10 Gainers' : 'Top 10 Losers'}
        </h3>
        <span className="text-[10px] font-medium text-muted-foreground bg-glass-fill px-2 py-0.5 rounded-full border border-border-subtle">
          {MOVER_CAP_LABEL}
        </span>
      </div>
      <div className={`${moverGrid} text-[11px] font-semibold uppercase tracking-wider text-dim pb-1.5 sm:pb-2 border-b border-border-subtle`}>
        <span className="text-right">#</span>
        <span>Stock</span>
        <span className="text-right">Price</span>
        <span className="text-center">Change</span>
      </div>
    </>
  );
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
      layout="position"
      layoutDependency={index}
      className={`${moverRow} sm:rounded-xl hover:bg-highlight/[0.03] transition-colors`}
      variants={cardContentVariants}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      title={
        stock.marketCap
          ? `${stock.symbol} • Mcap: ₹${Math.round(stock.marketCap).toLocaleString('en-IN')} Cr`
          : undefined
      }
    >
      <span className="text-xs font-mono font-medium text-dim text-right">{index + 1}</span>
      <Link
        href={`/stock/${encodeURIComponent(stock.symbol)}`}
        className="flex min-w-0 items-center self-stretch font-semibold text-[13px] sm:text-sm text-foreground hover:text-primary-text hover:underline tracking-tight transition-colors"
      >
        <span className="wrap-anywhere leading-4 sm:truncate sm:leading-5">{stock.symbol}</span>
      </Link>
      <span className="text-xs font-mono text-muted-foreground tabular-nums text-right">
        {formatPrice(stock.lastPrice)}
      </span>
      <span
        className={`text-xs font-bold font-mono py-0.5 rounded-md text-center ${
          isGain
            ? 'text-gain bg-success/10 border border-success/20'
            : 'text-negative-text bg-negative/10 border border-negative/20'
        }`}
      >
        {isGain ? '+' : ''}{stock.changePercent.toFixed(2)}%
      </span>
    </motion.div>
  );
}

function SkeletonCard({ type }: { type: 'gain' | 'loss' }) {
  return (
    <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl animate-pulse">
      <MoverHeader type={type} />
      <div className="divide-y divide-highlight/[0.03] sm:mt-1">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className={moverRow}>
            <div className="h-3 bg-muted/60 rounded" />
            <div className="max-w-20 h-4 bg-muted/60 rounded" />
            <div className="w-14 h-3.5 bg-muted/40 rounded" />
            <div className="h-[22px] bg-muted/60 rounded-md" />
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
        <SkeletonCard type="gain" />
        <SkeletonCard type="loss" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 md:gap-5">
      {/* Top 10 Gainers */}
      <ViewportCard className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl">
        <MoverHeader type="gain" />
        <div className="divide-y divide-highlight/[0.03] sm:mt-1">
          <AnimatePresence mode="popLayout">
            {uniqueGainers.slice(0, 10).map((stock, i) => (
              <MoverRow key={`${stock.symbol}-gain`} stock={stock} index={i} type="gain" />
            ))}
          </AnimatePresence>
          {uniqueGainers.length === 0 && (
            <p className="text-dim text-sm py-6 text-center">No gainers</p>
          )}
        </div>
      </ViewportCard>

      {/* Top 10 Losers */}
      <ViewportCard className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6 backdrop-blur-sm shadow-xl">
        <MoverHeader type="loss" />
        <div className="divide-y divide-highlight/[0.03] sm:mt-1">
          <AnimatePresence mode="popLayout">
            {uniqueLosers.slice(0, 10).map((stock, i) => (
              <MoverRow key={`${stock.symbol}-loss`} stock={stock} index={i} type="loss" />
            ))}
          </AnimatePresence>
          {uniqueLosers.length === 0 && (
            <p className="text-dim text-sm py-6 text-center">No losers</p>
          )}
        </div>
      </ViewportCard>
    </div>
  );
});
