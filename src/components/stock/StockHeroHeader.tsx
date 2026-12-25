'use client';

import { useRouter } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faChartLine,
  faClockRotateLeft,
  faShieldHalved,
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

const CAP_DOT: Record<string, string> = {
  Large: 'bg-primary-text',
  Mid: 'bg-brand-secondary-light',
  Small: 'bg-brand-highlight-light',
  Micro: 'bg-warning-text',
  Nano: 'bg-nano-highlight',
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
  const rankDotClass =
    band === 'hold' ? 'bg-gain' : band === 'warning' ? 'bg-warning-text' : 'bg-negative-text';
  const rankTextClass =
    band === 'hold' ? 'text-gain' : band === 'warning' ? 'text-warning-text' : 'text-negative-text';

  const initials = data.symbol.slice(0, 2);

  return (
    <div className="relative glass-card overflow-hidden">
      {/* Subtle ambient accent hairline at top */}
      <div
        className="absolute inset-x-0 top-0 h-px opacity-60"
        style={{
          background: isGain
            ? 'linear-gradient(90deg, transparent, var(--gain), transparent)'
            : 'linear-gradient(90deg, transparent, var(--loss), transparent)',
        }}
      />

      {/* Quiet top micro-bar: back link + exchange metadata */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2 border-b border-border-subtle text-[11px] text-dim">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Go back"
        >
          <FontAwesomeIcon icon={faArrowLeft} className="w-2.5 h-2.5" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2 tabular-nums">
          <span>{data.exchange} · {data.series}</span>
          {data.isin && (
            <>
              <span className="opacity-40">•</span>
              <span className="hidden sm:inline">{data.isin}</span>
            </>
          )}
          {isMarketOpen && (
            <>
              <span className="opacity-40">•</span>
              <span className="inline-flex items-center gap-1 text-gain font-semibold uppercase tracking-wider text-[10px]">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-positive opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-positive" />
                </span>
                Live
              </span>
            </>
          )}
        </div>
      </div>

      {/* Main compact row */}
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col gap-3.5 md:flex-row md:items-center md:justify-between">
        {/* Left: Monogram + Identity + Quiet metadata chips */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="hidden sm:flex w-11 h-11 rounded-xl shrink-0 items-center justify-center bg-gradient-to-br from-raised to-card-alt border border-border text-sm font-bold tracking-tight text-foreground/90 select-none shadow-inner">
            {initials}
          </div>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground leading-none">
                {data.symbol}
              </h1>
              <span className="text-xs text-muted-foreground truncate">
                {data.companyName}
              </span>
            </div>

            {/* Quiet monochrome metadata chips with semantic dots */}
            <div className="flex flex-wrap items-center gap-1.5">
              {data.sector && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-highlight/[0.04] border border-border-subtle text-[11px] font-medium text-muted-foreground">
                  {data.sector}
                </span>
              )}
              {data.marketCapCategory && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-highlight/[0.04] border border-border-subtle text-[11px] font-medium text-subtle tabular-nums">
                  <span className={`w-1.5 h-1.5 rounded-full ${CAP_DOT[data.marketCapCategory] ?? 'bg-dim'}`} />
                  {data.marketCapCategory} Cap{data.amfiRank ? ` #${data.amfiRank}` : ''}
                </span>
              )}
              {data.screener.rank !== null && (
                <button
                  type="button"
                  onClick={onOpenRankHistory}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-highlight/[0.04] hover:bg-highlight/[0.08] border border-border-subtle text-[11px] font-semibold tabular-nums transition-colors"
                  title="View 50-day rank history"
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${rankDotClass}`} />
                  <span className={rankTextClass}>Rank #{data.screener.rank}</span>
                </button>
              )}
              {data.position.status === 'held' && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-highlight/[0.04] border border-border-subtle text-[11px] font-medium text-primary-text">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary-text" />
                  Held
                </span>
              )}
              {data.isBE && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-warning/10 border border-warning/25 text-[11px] font-medium text-warning-text">
                  BE · T2T
                </span>
              )}
              {data.asmInfo && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-negative/10 border border-negative/25 text-[11px] font-medium text-negative-text"
                  title={data.asmInfo.desc}
                >
                  <FontAwesomeIcon icon={faShieldHalved} className="w-2.5 h-2.5" />
                  ASM {data.asmInfo.type} S{data.asmInfo.stage}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Price + inline delta + understated action buttons */}
        <div className="flex flex-col sm:flex-row md:flex-col items-start sm:items-center md:items-end justify-between gap-2 shrink-0">
          <div className="flex items-baseline gap-2.5 tabular-nums">
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-none">
              ₹{formatNumber(livePrice, 2)}
            </span>
            {dayChange !== null && dayChangePercent !== null && (
              <span
                className={`text-xs font-semibold leading-none ${
                  isGain ? 'text-gain' : 'text-loss'
                }`}
              >
                {isGain ? '+' : ''}₹{formatNumber(dayChange, 2)}{' '}
                <span className="opacity-85">
                  ({isGain ? '+' : ''}{dayChangePercent.toFixed(2)}%)
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {data.rankHistory.length > 0 && onOpenRankHistory && (
              <button
                type="button"
                onClick={onOpenRankHistory}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-highlight/[0.04] hover:bg-highlight/[0.09] border border-border text-[11px] font-medium text-subtle hover:text-foreground transition-colors"
              >
                <FontAwesomeIcon icon={faClockRotateLeft} className="w-3 h-3 text-muted-foreground" />
                <span>Rank History</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAdvancedChart}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary/12 hover:bg-primary/20 border border-primary/30 text-[11px] font-semibold text-primary-text hover:text-primary-200 transition-colors cursor-pointer"
            >
              <FontAwesomeIcon icon={faChartLine} className="w-3 h-3" />
              <span>Advanced Chart</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
