'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faShieldHalved } from '@fortawesome/free-solid-svg-icons';
import { rankBand } from '@/lib/screener/rank-band';
import type { StockDetailsBundle } from '@/app/actions/stock-details';

interface StockHeroHeaderProps {
  data: StockDetailsBundle;
  isMarketOpen: boolean;
  onRankClick?: () => void;
}

function toDisplayName(name: string): string {
  // Convert ALL-CAPS DB names ("SANSERA ENGINEERING LTD") into crisp Title Case
  if (name === name.toUpperCase() && /[A-Z]/.test(name)) {
    return name
      .toLowerCase()
      .replace(/\b([a-z])/g, c => c.toUpperCase())
      .replace(/\b(Ltd|Pvt|Llp|Inc|Co)\b/gi, m => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase());
  }
  return name;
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
  isMarketOpen,
  onRankClick,
}: StockHeroHeaderProps) {
  const band = data.screener.rank !== null ? rankBand(data.screener.rank) : null;
  const rankTextClass =
    band === 'hold' ? 'text-gain' : band === 'warning' ? 'text-warning-text' : 'text-negative-text';

  return (
    <header className="min-w-0 sm:space-y-1 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-0.5">
      <div className="max-sm:contents flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h1 className="page-title leading-none">
          {data.symbol}
        </h1>

        {isMarketOpen && (
          <span className="inline-flex items-center gap-1 text-gain font-semibold uppercase tracking-wider text-[10px]">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-positive opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-positive" />
            </span>
            Live
          </span>
        )}

        {data.isBE && (
          <span className="text-[11px] font-medium text-warning-text">BE · T2T</span>
        )}

        {data.asmInfo && (
          <span
            className="inline-flex items-center gap-1 text-[11px] font-medium text-negative-text"
            title={data.asmInfo.desc}
          >
            <FontAwesomeIcon icon={faShieldHalved} className="w-2.5 h-2.5" />
            ASM {data.asmInfo.type} S{data.asmInfo.stage}
          </span>
        )}
      </div>

      <div className="max-sm:contents flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="truncate max-sm:order-1 max-sm:basis-full">{toDisplayName(data.companyName)}</span>
        {data.sector && (
          <span className="inline-flex items-center gap-2 text-dim max-sm:order-2 max-sm:text-[11px] max-sm:wrap-anywhere">
            <span aria-hidden="true" className="opacity-40 max-sm:hidden">·</span>
            <span>{data.sector}</span>
          </span>
        )}
        {data.screener.rank !== null && (
          <button
            type="button"
            onClick={onRankClick}
            className="inline-flex items-center justify-center max-sm:min-h-8! gap-1.5 px-2 py-0.5 rounded-full bg-highlight/[0.04] hover:bg-highlight/[0.08] border border-border-subtle text-[11px] font-semibold tabular-nums transition-colors"
            title="Jump to 50-day rank history"
          >
            <span className={rankTextClass}>#{data.screener.rank}</span>
          </button>
        )}
        {data.marketCapCategory && (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-highlight/[0.04] border border-border-subtle text-[11px] font-medium text-subtle tabular-nums">
            <span className={`w-1.5 h-1.5 rounded-full ${CAP_DOT[data.marketCapCategory] ?? 'bg-dim'}`} />
            <span>{data.marketCapCategory} Cap</span>
            {data.amfiRank && (
              <>
                <span aria-hidden="true" className="text-dim">·</span>
                <span className="text-muted-foreground">#{data.amfiRank}</span>
              </>
            )}
          </span>
        )}
      </div>
    </header>
  );
}
