'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faShieldHalved } from '@fortawesome/free-solid-svg-icons';
import { formatNumber } from '@/lib/format';
import { rankBand } from '@/lib/screener/rank-band';
import type { StockDetailsBundle } from '@/app/actions/stock-details';

interface StockHeroHeaderProps {
  data: StockDetailsBundle;
  livePrice: number;
  dayChange: number | null;
  dayChangePercent: number | null;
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

export default function StockHeroHeader({
  data,
  livePrice,
  dayChange,
  dayChangePercent,
  isMarketOpen,
  onRankClick,
}: StockHeroHeaderProps) {
  const isGain = (dayChange ?? 0) >= 0;
  const band = data.screener.rank !== null ? rankBand(data.screener.rank) : null;
  const rankDotClass =
    band === 'hold' ? 'bg-gain' : band === 'warning' ? 'bg-warning-text' : 'bg-negative-text';
  const rankTextClass =
    band === 'hold' ? 'text-gain' : band === 'warning' ? 'text-warning-text' : 'text-negative-text';

  const metaParts: string[] = [];
  if (data.sector) metaParts.push(data.sector);
  if (data.marketCapCategory) {
    metaParts.push(`${data.marketCapCategory} Cap${data.amfiRank ? ` #${data.amfiRank}` : ''}`);
  }

  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-border-subtle">
      {/* Left: Symbol + Company Name + Quiet inline metadata */}
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-none">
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

          {data.screener.rank !== null && (
            <button
              type="button"
              onClick={onRankClick}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-highlight/[0.04] hover:bg-highlight/[0.08] text-[11px] font-semibold tabular-nums transition-colors"
              title="Jump to 50-day rank history"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${rankDotClass}`} />
              <span className={rankTextClass}>#{data.screener.rank}</span>
            </button>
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

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="truncate">{toDisplayName(data.companyName)}</span>
          {metaParts.map(part => (
            <span key={part} className="inline-flex items-center gap-2 text-dim">
              <span aria-hidden="true" className="opacity-40">·</span>
              <span className="tabular-nums">{part}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Right: Crisp Price + % change pill */}
      <div className="flex items-baseline gap-2.5 tabular-nums shrink-0 sm:justify-end">
        <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground leading-none">
          ₹{formatNumber(livePrice, 2)}
        </span>
        {dayChangePercent !== null && (
          <span
            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-xs font-semibold leading-none border ${
              isGain
                ? 'bg-success/10 text-gain border-success/25'
                : 'bg-destructive/10 text-loss border-destructive/25'
            }`}
          >
            <span className="text-[10px] leading-none">{isGain ? '▲' : '▼'}</span>
            {isGain ? '+' : ''}{dayChangePercent.toFixed(2)}%
          </span>
        )}
      </div>
    </header>
  );
}
