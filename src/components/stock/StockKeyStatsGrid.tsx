'use client';

import { format, parseISO } from 'date-fns';
import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle, StockFundamentalsBundle } from '@/app/actions/stock-details';

interface StockKeyStatsGridProps {
  data: StockDetailsBundle;
  fundamentals: StockFundamentalsBundle | null;
  fundamentalsLoading?: boolean;
}

function parseNumeric(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = val.replace(/[₹,%]/g, '').replace(/,/g, '').trim();
  const n = Number(cleaned);
  return cleaned !== '' && Number.isFinite(n) ? n : null;
}

function fmtShortDate(ymd: string): string {
  try {
    return format(parseISO(ymd), 'd MMM yyyy');
  } catch {
    return ymd;
  }
}

export default function StockKeyStatsGrid({
  data,
  fundamentals,
  fundamentalsLoading = false,
}: StockKeyStatsGridProps) {
  const med6mCr = data.screener.medianTurnoverCr ?? data.marketQuality.medianTurnover6mCr;

  const peRatio = fundamentals?.keyRatios?.find(r => /^p\/?e$/i.test(r.name.trim())) ?? null;
  const peComp = peRatio ? parseNumeric(peRatio.company_value) : null;
  const peSect = peRatio ? parseNumeric(peRatio.sector_value) : null;
  const peBetter = peComp !== null && peSect !== null ? peComp <= peSect : null;

  const circuitBandPct = (() => {
    const lcl = data.quote.lowerCircuitLimit;
    const ucl = data.quote.upperCircuitLimit;
    if (lcl && ucl && ucl > lcl && lcl > 0) {
      return Math.round(((ucl - lcl) / (ucl + lcl)) * 100);
    }
    const fallback = data.marketQuality.circuitBandPct ?? data.screener.circuitBandPct;
    return fallback !== null ? Math.round(fallback) : null;
  })();
  const hasCircuitLimits = Boolean(data.quote.lowerCircuitLimit && data.quote.upperCircuitLimit);
  const showCircuit = !data.isFnO && circuitBandPct !== null;

  const ddPct = data.ath?.awayPct ?? data.week52?.awayFromHighPct ?? null;

  return (
    <div className="glass-card panel-body flex flex-col gap-3 h-full">
      <h2 className="panel-title">Key Statistics</h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4 flex-1 content-between">
        {/* Market Cap */}
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            Market Cap
          </div>
          <div className="text-sm font-bold tabular-nums leading-tight text-foreground truncate">
            {data.marketCapCr ? `₹${formatNumber(data.marketCapCr, 0, 0)} Cr` : '—'}
          </div>
        </div>

        {/* 6M Median Volume */}
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            6M Med Vol
          </div>
          <div className="text-sm font-bold tabular-nums leading-tight text-foreground truncate">
            {med6mCr !== null ? `₹${formatNumber(med6mCr, 0, 0)} Cr` : '—'}
          </div>
        </div>

        {/* P/E Ratio (simplified, no bars) */}
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            P/E Ratio
          </div>
          {fundamentalsLoading && !peRatio ? (
            <div className="h-4 w-14 rounded bg-raised/70 animate-pulse mt-0.5" aria-hidden="true" />
          ) : peRatio ? (
            <>
              <div
                className={`text-sm font-bold tabular-nums leading-tight ${
                  peBetter === null ? 'text-foreground' : peBetter ? 'text-gain' : 'text-warning-text'
                }`}
              >
                {peRatio.company_value || '—'}
              </div>
              {peRatio.sector_value && (
                <div className="text-[10px] text-dim tabular-nums">
                  Sector {peRatio.sector_value}
                </div>
              )}
            </>
          ) : (
            <div className="text-sm font-bold tabular-nums leading-tight text-dim">—</div>
          )}
        </div>

        {/* ATH with Date */}
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            ATH
          </div>
          <div className="text-sm font-bold tabular-nums leading-tight text-foreground">
            {data.ath ? `₹${formatNumber(data.ath.price, 0, 0)}` : '—'}
          </div>
          {data.ath?.date && (
            <div className="text-[10px] text-dim tabular-nums">
              {fmtShortDate(data.ath.date)}
            </div>
          )}
        </div>

        {/* Drawdown from ATH */}
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            Drawdown
          </div>
          <div
            className={`text-sm font-bold tabular-nums leading-tight ${
              ddPct === null ? 'text-dim' : ddPct >= -0.1 ? 'text-gain' : 'text-loss'
            }`}
          >
            {ddPct !== null ? `${ddPct.toFixed(1)}%` : '—'}
          </div>
        </div>

        {/* Beta (1Y) */}
        <div className="space-y-0.5 min-w-0">
          <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            Beta (1Y)
          </div>
          <div className="text-sm font-bold tabular-nums leading-tight text-foreground">
            {data.beta1y !== null ? data.beta1y.toFixed(2) : '—'}
          </div>
        </div>

        {/* Circuit Band (non-F&O only) */}
        {showCircuit && (
          <div className="space-y-0.5 min-w-0">
            <div className="text-[10px] font-semibold text-dim uppercase tracking-wider">
              Circuit
            </div>
            <div
              className="text-sm font-bold tabular-nums leading-tight text-foreground"
              title={
                hasCircuitLimits
                  ? `₹${formatNumber(data.quote.lowerCircuitLimit!, 2)} – ₹${formatNumber(data.quote.upperCircuitLimit!, 2)}`
                  : undefined
              }
            >
              {circuitBandPct}%
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
