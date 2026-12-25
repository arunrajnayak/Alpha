'use client';

import { useRouter } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faChartLine,
  faClockRotateLeft,
  faShieldHalved,
  faBriefcase,
} from '@fortawesome/free-solid-svg-icons';
import { formatNumber } from '@/lib/format';
import { rankBand } from '@/lib/screener/rank-band';
import type { StockDetailsBundle } from '@/app/actions/stock-details';

interface StockHeroHeaderProps {
  data: StockDetailsBundle;
  livePrice: number;
  dayChange: number | null;
  dayChangePercent: number | null;
  isMarketOpen: boolean;
  onOpenAdvancedChart: () => void;
  onOpenRankHistory?: () => void;
}

const CAP_BADGE: Record<string, string> = {
  Large: 'bg-primary/15 text-primary-text border-primary/25',
  Mid: 'bg-brand-secondary/15 text-brand-secondary-light border-brand-secondary/25',
  Small: 'bg-brand-highlight/15 text-brand-highlight-light border-brand-highlight/25',
  Micro: 'bg-warning/15 text-warning-text border-warning/25',
  Nano: 'bg-nano/15 text-nano-highlight border-nano/25',
};

export default function StockHeroHeader({
  data,
  livePrice,
  dayChange,
  dayChangePercent,
  isMarketOpen,
  onOpenAdvancedChart,
  onOpenRankHistory,
}: StockHeroHeaderProps) {
  const router = useRouter();
  const isGain = (dayChange ?? 0) >= 0;
  const band = data.screener.rank !== null ? rankBand(data.screener.rank) : null;
  const rankBadgeClass =
    band === 'hold'
      ? 'bg-success/15 text-gain border-success/30'
      : band === 'warning'
      ? 'bg-warning/15 text-warning-text border-warning/30'
      : 'bg-negative/15 text-negative-text border-negative/30';

  return (
    <div className="glass-card panel-body">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        {/* Left: Back + Identity + Badges */}
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-glass-fill hover:bg-glass-hover border border-border-subtle text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Go back"
            >
              <FontAwesomeIcon icon={faArrowLeft} className="w-3 h-3" />
              <span>Back</span>
            </button>

            <span className="text-[11px] font-medium text-dim uppercase tracking-wider">
              {data.exchange} · {data.series}
              {data.isin ? ` · ${data.isin}` : ''}
            </span>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground leading-none">
                {data.symbol}
              </h1>
              {isMarketOpen && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-positive/15 border border-positive/30 text-[10px] font-bold text-gain uppercase tracking-wider">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-positive opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-positive" />
                  </span>
                  Live
                </span>
              )}
            </div>
            <p className="text-sm sm:text-base text-muted-foreground mt-1 truncate">
              {data.companyName}
            </p>
          </div>

          {/* Badges row */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {data.sector && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-glass-fill border border-border text-subtle">
                {data.sector}
              </span>
            )}
            {data.marketCapCategory && (
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  CAP_BADGE[data.marketCapCategory] ?? 'bg-glass-fill border-border text-subtle'
                }`}
              >
                {data.marketCapCategory} Cap
                {data.amfiRank ? ` #${data.amfiRank}` : ''}
              </span>
            )}
            {data.screener.rank !== null && (
              <button
                type="button"
                onClick={onOpenRankHistory}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border tabular-nums transition-opacity hover:opacity-85 ${rankBadgeClass}`}
                title="View 50-day rank history"
              >
                Rank #{data.screener.rank}
                {data.screener.rankChange !== null && data.screener.rankChange !== 0 && (
                  <span className="ml-1 opacity-85">
                    ({data.screener.rankChange > 0 ? `↑${data.screener.rankChange}` : `↓${Math.abs(data.screener.rankChange)}`})
                  </span>
                )}
              </button>
            )}
            {data.isBE && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-warning/15 text-warning-text border-warning/30">
                BE · Trade-to-Trade
              </span>
            )}
            {data.asmInfo && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-negative/15 text-negative-text border-negative/30"
                title={data.asmInfo.desc}
              >
                <FontAwesomeIcon icon={faShieldHalved} className="w-3 h-3" />
                ASM {data.asmInfo.type} S{data.asmInfo.stage}
              </span>
            )}
            {data.position.status === 'held' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-primary/15 text-primary-text border-primary/30">
                <FontAwesomeIcon icon={faBriefcase} className="w-2.5 h-2.5" />
                In Portfolio
              </span>
            )}
          </div>
        </div>

        {/* Right: Price + Actions */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0">
          <div className="lg:text-right">
            <div className="text-3xl sm:text-4xl font-black tabular-nums tracking-tight text-foreground leading-none">
              ₹{formatNumber(livePrice, 2)}
            </div>
            {dayChange !== null && dayChangePercent !== null && (
              <div
                className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-sm font-bold tabular-nums border ${
                  isGain
                    ? 'bg-success/10 text-gain border-success/25'
                    : 'bg-destructive/10 text-loss border-destructive/25'
                }`}
              >
                <span>
                  {isGain ? '+' : ''}₹{formatNumber(dayChange, 2)}
                </span>
                <span className="opacity-85">
                  ({isGain ? '+' : ''}{dayChangePercent.toFixed(2)}%)
                </span>
              </div>
            )}
            {data.screener.computedDate && (
              <p className="text-[11px] text-dim mt-1">
                Screener data: {data.screener.computedDate}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {data.rankHistory.length > 0 && onOpenRankHistory && (
              <button
                type="button"
                onClick={onOpenRankHistory}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-glass-fill hover:bg-glass-hover border border-border text-xs font-semibold text-subtle hover:text-foreground transition-colors"
              >
                <FontAwesomeIcon icon={faClockRotateLeft} className="w-3.5 h-3.5" />
                <span>Rank History</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAdvancedChart}
              className="btn-gradient inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-sm cursor-pointer"
            >
              <FontAwesomeIcon icon={faChartLine} className="w-3.5 h-3.5" />
              <span>Advanced Chart</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
