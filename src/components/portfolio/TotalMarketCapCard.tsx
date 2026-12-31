'use client';

import { Building2, ChartLine } from 'lucide-react';
import AnimatedNumber from '../ui/AnimatedNumber';
import { formatMarketCapCr, getMarketCapAnimatedParts } from '@/lib/finance/market-cap';

interface TotalMarketCapCardProps {
  totalMarketCapCr: number;
  stockCount: number;
  coveredCount?: number;
  onClick?: () => void;
}

export default function TotalMarketCapCard({
  totalMarketCapCr,
  stockCount,
  coveredCount,
  onClick,
}: TotalMarketCapCardProps) {
  const { value, suffix, decimals } = getMarketCapAnimatedParts(totalMarketCapCr);
  const hasValue = totalMarketCapCr > 0;
  const countLabel =
    coveredCount !== undefined && coveredCount < stockCount
      ? `${coveredCount}/${stockCount} stocks`
      : `${stockCount} ${stockCount === 1 ? 'stock' : 'stocks'}`;

  const content = (
    <>
      <div className="flex items-center justify-between gap-1.5 mb-2 w-full">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div className="size-7 shrink-0 sm:size-8 rounded-lg bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center">
            <Building2 className="size-3.5 text-brand-secondary-text" aria-hidden="true" />
          </div>
          <span className="text-[10px] sm:text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">
            Total Market Cap
          </span>
        </div>
        {onClick && (
          <ChartLine
            className="size-3 text-dim group-hover:text-brand-secondary-text transition-colors shrink-0"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="flex-1 flex flex-col justify-center w-full">
        <div className="text-xl sm:text-2xl font-bold text-brand-secondary-text tabular-nums mb-0.5 leading-tight">
          {hasValue ? (
            <AnimatedNumber value={value} prefix="₹" suffix={suffix} decimals={decimals} />
          ) : (
            <span className="text-disabled">—</span>
          )}
        </div>
        <div className="text-[11px] sm:text-xs text-dim font-medium truncate">
          {hasValue ? `${formatMarketCapCr(totalMarketCapCr)} · ${countLabel}` : countLabel}
        </div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="View Total Market Cap history chart"
        className="group glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-10 h-full w-full flex flex-col text-left transition-colors hover:border-highlight/20 hover:bg-glass-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="glass-card p-2.5 sm:p-4 animate-fade-in-up stagger-10 h-full flex flex-col">
      {content}
    </div>
  );
}
