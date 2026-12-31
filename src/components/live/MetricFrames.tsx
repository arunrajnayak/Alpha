import type { ReactNode } from 'react';
import Skeleton from '@/components/ui/Skeleton';

function Bar({ width }: { width: string }) {
  return <span aria-hidden className="inline-block max-w-full rounded-md bg-popover animate-pulse h-[1em]" style={{ width }} />;
}

export function PnlFrame({ isPositive, preopen, sparkline, change, gain, equity }: {
  isPositive?: boolean; preopen?: boolean; sparkline?: ReactNode; change?: ReactNode; gain?: ReactNode; equity?: ReactNode;
}) {
  return (
    <div className="relative z-10 flex h-full flex-col justify-between gap-1.5 p-2 sm:p-3 @min-[280px]:p-4">
        <div className="flex flex-col items-start @min-[200px]:flex-row @min-[200px]:flex-wrap @min-[200px]:items-center justify-between gap-1">
            <p className={`text-[10px] @min-[210px]:text-[11px] font-medium uppercase tracking-wide ${isPositive == null ? 'text-muted-foreground' : isPositive ? 'text-success-light/90' : 'text-destructive-light/90'}`}>
                {preopen ? 'Pre-Open P&L' : "Today's P&L"}
            </p>
            <span className={`rounded-full whitespace-nowrap px-2.5 py-0.5 text-base @min-[220px]:text-[19px] font-bold leading-tight ${isPositive == null ? 'bg-muted' : isPositive ? 'bg-success/20 text-success-light' : 'bg-destructive/20 text-destructive-light'}`}>
                {change ?? <Bar width="4em" />}
            </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1">
        {gain !== null && <h2 className={`metric-value whitespace-nowrap ${isPositive ? 'text-gain' : 'text-loss'}`}>
            {gain ?? <Bar width="5em" />}
        </h2>}
        {sparkline}
        </div>
        {equity !== null && <div className="flex flex-wrap items-baseline justify-between gap-x-2 border-t border-highlight/10 pt-2">
            <span className="text-[13px] @min-[260px]:text-sm font-medium text-muted-foreground">Total Equity</span>
            <span className="text-sm @min-[260px]:text-base font-semibold tabular-nums text-foreground">
                {equity ?? <Bar width="6em" />}
            </span>
        </div>}
    </div>
  );
}

export function MarketFrame({ change, price, breadth }: {
  change?: ReactNode; price?: ReactNode; breadth?: ReactNode;
}) {
  return (
    <div className="relative z-10 flex h-full flex-col justify-between gap-1.5 p-2 sm:p-3 @min-[280px]:p-4">
        <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
                <p className="text-[10px] @min-[210px]:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Nifty 50
                </p>
                {change === undefined ? <Bar width="3em" /> : change}
            </div>
            <div className="text-[length:clamp(1rem,6.5cqi,1.375rem)] font-bold leading-none tabular-nums">
                {price ?? <Bar width="4em" />}
            </div>
        </div>
        {breadth ?? <Skeleton className="h-12" />}
    </div>
  );
}

export function BreadthFrame({ render }: { render?: (key: "advances" | "declines") => ReactNode }) {
  return (
    <>
    <p className="relative px-3 pt-3 @min-[280px]:px-4 @min-[280px]:pt-4 text-[10px] @min-[210px]:text-[11px] font-medium text-foreground/80 uppercase tracking-wide drop-shadow-md">Portfolio Breadth</p>
    {(['advances', 'declines'] as const).map(key => {
        const advancing = key === 'advances';
        return (
            <div key={key} className={`absolute drop-shadow-md ${advancing ? 'bottom-3 left-3 @min-[280px]:left-4 text-foreground' : 'top-11 right-3 @min-[280px]:right-4 text-right text-caution-100'}`}>
                <div className="text-[26px] font-bold leading-none">
                    {render ? render(key) : <Bar width="1.5em" />}
                </div>
                <p className="text-[13px] @min-[210px]:text-sm font-semibold">{advancing ? 'Advancing' : 'Declining'}</p>
            </div>
        );
    })}
    </>
  );
}

export function CapsFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="relative z-10 p-2 sm:p-3 @min-[280px]:px-4 @min-[280px]:pt-4 h-full flex flex-col">
        <p className="text-[10px] @min-[210px]:text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1">Breadth by MCap</p>
        {children ?? <Skeleton className="flex-1" />}
    </div>
  );
}
