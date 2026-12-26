'use client';

import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle, StockFundamentalsBundle } from '@/app/actions/stock-details';

interface StockKeyStatsGridProps {
  data: StockDetailsBundle;
  livePrice: number;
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

function RangeBar({
  title,
  lowLabel,
  lowVal,
  highLabel,
  highVal,
  current,
  badge,
  subText,
}: {
  title: string;
  lowLabel: string;
  lowVal: number;
  highLabel: string;
  highVal: number;
  current: number;
  badge?: string;
  subText?: string;
}) {
  const pct = highVal > lowVal ? Math.max(0, Math.min(100, ((current - lowVal) / (highVal - lowVal)) * 100)) : 50;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-foreground">{title}</span>
        {badge && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-glass-fill border border-border-subtle text-muted-foreground tabular-nums">
            {badge}
          </span>
        )}
      </div>

      <div className="relative h-1.5 rounded-full bg-raised border border-border-subtle">
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${pct}%`,
            background: 'linear-gradient(90deg, var(--loss) 0%, var(--warning-text) 45%, var(--gain) 100%)',
          }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-highlight border-2 border-card-alt shadow-md"
          style={{ left: `${pct}%` }}
          title={`Current: ₹${formatNumber(current, 2)}`}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] tabular-nums">
        <div>
          <span className="text-dim">{lowLabel} </span>
          <span className="font-semibold text-subtle">₹{formatNumber(lowVal, 2)}</span>
        </div>
        {subText && <span className="text-[10px] text-dim hidden sm:inline">{subText}</span>}
        <div className="text-right">
          <span className="text-dim">{highLabel} </span>
          <span className="font-semibold text-subtle">₹{formatNumber(highVal, 2)}</span>
        </div>
      </div>
    </div>
  );
}

export default function StockKeyStatsGrid({
  data,
  livePrice,
  fundamentals,
  fundamentalsLoading = false,
}: StockKeyStatsGridProps) {
  const dayVolShares = data.quote.volume;
  const dayPx = data.quote.vwap || data.quote.lastPrice;
  const dayTurnoverCr =
    dayVolShares && dayVolShares > 0 && dayPx && dayPx > 0 ? (dayVolShares * dayPx) / 1e7 : null;
  const med6mCr = data.screener.medianTurnoverCr ?? data.marketQuality.medianTurnover6mCr;
  const med1yCr = data.marketQuality.medianTurnover1yCr;
  const volMax = Math.max(dayTurnoverCr ?? 0, med6mCr ?? 0, med1yCr ?? 0, 1);
  const volRatio = dayTurnoverCr !== null && med6mCr && med6mCr > 0 ? dayTurnoverCr / med6mCr : null;

  const peRatio = fundamentals?.keyRatios?.find(r => /^p\/?e$/i.test(r.name.trim())) ?? null;
  const peComp = peRatio ? parseNumeric(peRatio.company_value) : null;
  const peSect = peRatio ? parseNumeric(peRatio.sector_value) : null;
  const peBetter = peComp !== null && peSect !== null ? peComp <= peSect : null;
  const peMax = Math.max(Math.abs(peComp ?? 0), Math.abs(peSect ?? 0), 1);

  const betaSub =
    data.beta1y !== null
      ? data.beta1y > 1.3
        ? 'Aggressive'
        : data.beta1y < 0.8
        ? 'Defensive'
        : 'Market-like'
      : undefined;

  const volBars = [
    {
      label: 'Today',
      val: dayTurnoverCr,
      color: volRatio !== null && volRatio >= 1 ? 'var(--gain)' : 'var(--primary)',
    },
    { label: '6M Med', val: med6mCr, color: 'var(--brand-secondary-light)' },
    { label: '1Y Med', val: med1yCr, color: 'var(--dim)' },
  ];

  const hasRanges = Boolean(data.week52);
  const showSeparateAth = Boolean(
    data.ath && data.week52 && data.ath.price > data.week52.high * 1.005
  );

  return (
    <div className="glass-card panel-body space-y-3">
      <h2 className="panel-title">Key Statistics</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-stretch">
        {/* Col 1: Compact Price Ranges */}
        {hasRanges && (
          <div className="lg:col-span-4 rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col justify-center gap-3.5">
            {data.week52 && (
              <RangeBar
                title="52-Week Range"
                lowLabel="L"
                lowVal={data.week52.low}
                highLabel={showSeparateAth ? 'H' : 'H / ATH'}
                highVal={data.week52.high}
                current={livePrice}
                badge={`${data.week52.awayFromHighPct.toFixed(1)}%`}
                subText={`+${data.week52.aboveLowPct.toFixed(1)}% from L`}
              />
            )}

            {showSeparateAth && data.ath && data.week52 && (
              <div className="pt-2.5 border-t border-border-subtle">
                <RangeBar
                  title="ATH Distance"
                  lowLabel="52W L"
                  lowVal={data.week52.low}
                  highLabel="ATH"
                  highVal={data.ath.price}
                  current={livePrice}
                  badge={`${data.ath.awayPct.toFixed(1)}%`}
                  subText={data.ath.date}
                />
              </div>
            )}
          </div>
        )}

        {/* Col 2: Compact Volume Comparison Bars */}
        <div className={`${hasRanges ? 'lg:col-span-4' : 'lg:col-span-6'} rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col justify-center gap-2`}>
          <span className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            Volume
          </span>
          <div className="space-y-1.5">
            {volBars.map(bar => {
              const pct = bar.val && bar.val > 0 ? Math.max(4, Math.min(100, (bar.val / volMax) * 100)) : 0;
              return (
                <div key={bar.label} className="flex items-center gap-2 text-[11px] tabular-nums">
                  <span className="w-12 text-dim shrink-0">{bar.label}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-raised overflow-hidden">
                    {pct > 0 && (
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: bar.color }}
                      />
                    )}
                  </div>
                  <span className="w-16 text-right font-semibold text-foreground shrink-0">
                    {bar.val !== null ? `₹${bar.val.toFixed(1)} Cr` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Col 3: Compact Market Cap, Beta, P/E vs Sector */}
        <div className={`${hasRanges ? 'lg:col-span-4' : 'lg:col-span-6'} md:col-span-2 flex flex-col gap-2.5`}>
          <div className="grid grid-cols-2 gap-2.5 flex-1">
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3 py-2.5 flex flex-col justify-center gap-0.5">
              <span className="text-[10px] font-semibold text-dim uppercase tracking-wider">
                Market Cap
              </span>
              <span className="text-sm font-bold tabular-nums leading-tight text-foreground">
                {data.marketCapCr ? `₹${formatNumber(data.marketCapCr, 0)} Cr` : '—'}
              </span>
            </div>

            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3 py-2.5 flex flex-col justify-center gap-0.5">
              <span className="text-[10px] font-semibold text-dim uppercase tracking-wider">
                Beta (1Y)
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm font-bold tabular-nums leading-tight text-foreground">
                  {data.beta1y !== null ? data.beta1y.toFixed(2) : '—'}
                </span>
                {betaSub && <span className="text-[10px] text-dim">{betaSub}</span>}
              </div>
            </div>
          </div>

          {fundamentalsLoading && !peRatio ? (
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3 py-2.5 space-y-1.5" aria-hidden="true">
              <div className="flex items-center justify-between gap-2">
                <div className="h-3.5 w-24 rounded bg-raised/70 animate-pulse" />
                <div className="h-3 w-16 rounded bg-raised/70 animate-pulse" />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="h-1 rounded-full bg-raised/70 animate-pulse" />
                <div className="h-1 rounded-full bg-raised/70 animate-pulse" />
              </div>
            </div>
          ) : peRatio ? (
            <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">
                    {peRatio.name}
                  </span>
                  <span className="font-bold text-foreground">
                    {peRatio.company_value || '—'}
                  </span>
                  {peBetter !== null && (
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                        peBetter ? 'bg-success/15 text-gain' : 'bg-warning/15 text-warning-text'
                      }`}
                    >
                      {peBetter ? 'Cheaper' : 'Richer'}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-dim">
                  Sector <span className="text-subtle font-semibold">{peRatio.sector_value || '—'}</span>
                </span>
              </div>
              {peComp !== null && peSect !== null && (
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="h-1 rounded-full bg-raised overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, (Math.abs(peComp) / peMax) * 100)}%` }}
                    />
                  </div>
                  <div className="h-1 rounded-full bg-raised overflow-hidden">
                    <div
                      className="h-full rounded-full bg-dim/70"
                      style={{ width: `${Math.min(100, (Math.abs(peSect) / peMax) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
