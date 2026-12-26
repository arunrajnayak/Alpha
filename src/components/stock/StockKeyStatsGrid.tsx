'use client';

import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle, StockFundamentalsBundle } from '@/app/actions/stock-details';

interface StockKeyStatsGridProps {
  data: StockDetailsBundle;
  livePrice: number;
  fundamentals: StockFundamentalsBundle | null;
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

export default function StockKeyStatsGrid({ data, livePrice, fundamentals }: StockKeyStatsGridProps) {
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

  const metricTiles: Array<{ label: string; value: string; sub?: string; tone?: string }> = [
    {
      label: 'Beta (1Y vs N50)',
      value: data.beta1y !== null ? data.beta1y.toFixed(2) : '—',
      sub:
        data.beta1y !== null
          ? data.beta1y > 1.3
            ? 'Aggressive'
            : data.beta1y < 0.8
            ? 'Defensive'
            : 'Market-like'
          : undefined,
    },
    {
      label: '200 DMA',
      value:
        data.screener.aboveDma200Pct !== null
          ? `${data.screener.aboveDma200Pct >= 0 ? '+' : ''}${data.screener.aboveDma200Pct.toFixed(1)}%`
          : '—',
      sub: (() => {
        const d = data.dmaLadder.find(x => x.period === 200)?.value;
        return d ? `₹${formatNumber(d, 0)}` : undefined;
      })(),
      tone:
        data.screener.aboveDma200Pct === null
          ? undefined
          : data.screener.aboveDma200Pct >= 0
          ? 'text-gain'
          : 'text-loss',
    },
    {
      label: 'Circuit Band',
      value: (() => {
        const lcl = data.quote.lowerCircuitLimit;
        const ucl = data.quote.upperCircuitLimit;
        if (lcl && ucl && ucl > lcl && lcl > 0) {
          const halfPct = ((ucl - lcl) / (ucl + lcl)) * 100;
          return `${Math.round(halfPct)}%`;
        }
        const fallback = data.marketQuality.circuitBandPct ?? data.screener.circuitBandPct;
        return fallback !== null ? `${fallback}%` : '—';
      })(),
      sub:
        data.quote.lowerCircuitLimit && data.quote.upperCircuitLimit
          ? `₹${formatNumber(data.quote.lowerCircuitLimit, 0)} – ₹${formatNumber(data.quote.upperCircuitLimit, 0)}`
          : undefined,
    },
  ];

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

  return (
    <div className="glass-card panel-body space-y-4">
      <h2 className="panel-title">Key Statistics</h2>

      {/* Row 1: Price Ranges */}
      {hasRanges && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-4 border-b border-border-subtle">
          {data.week52 && (
            <RangeBar
              title="52-Week Range"
              lowLabel="52W L"
              lowVal={data.week52.low}
              highLabel="52W H"
              highVal={data.week52.high}
              current={livePrice}
              badge={`${data.week52.awayFromHighPct.toFixed(1)}% off High`}
              subText={`+${data.week52.aboveLowPct.toFixed(1)}% from Low`}
            />
          )}

          {data.ath && data.week52 && (
            <RangeBar
              title="All-Time High Distance"
              lowLabel="52W L"
              lowVal={data.week52.low}
              highLabel="ATH"
              highVal={data.ath.price}
              current={livePrice}
              badge={`${data.ath.awayPct.toFixed(1)}% off ATH`}
              subText={`ATH on ${data.ath.date}`}
            />
          )}
        </div>
      )}

      {/* Row 2: Market Cap + Volume comparison bars */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col justify-center gap-0.5">
          <span className="text-[10px] font-semibold text-dim uppercase tracking-wider">
            Market Cap
          </span>
          <span className="text-sm sm:text-base font-bold tabular-nums leading-tight text-foreground">
            {data.marketCapCr ? `₹${formatNumber(data.marketCapCr, 0)} Cr` : '—'}
          </span>
        </div>

        <div className="sm:col-span-2 rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col gap-2">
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
      </div>

      {/* Row 3: P/E (when available) + Beta + 200 DMA + Circuit Band */}
      <div className={`grid grid-cols-2 ${peRatio ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3`}>
        {peRatio && (
          <div className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-dim">
                {peRatio.name}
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
            <div className="text-sm sm:text-base font-bold tabular-nums text-foreground leading-tight">
              {peRatio.company_value || '—'}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-dim tabular-nums">
                <span>Sector</span>
                <span>{peRatio.sector_value || '—'}</span>
              </div>
              {peComp !== null && peSect !== null && (
                <div className="space-y-0.5">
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
          </div>
        )}

        {metricTiles.map(item => (
          <div
            key={item.label}
            className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col justify-between gap-0.5"
          >
            <span className="text-[10px] font-semibold text-dim uppercase tracking-wider">
              {item.label}
            </span>
            <span className={`text-sm sm:text-base font-bold tabular-nums leading-tight ${item.tone ?? 'text-foreground'}`}>
              {item.value}
            </span>
            {item.sub && <span className="text-[11px] text-muted-foreground tabular-nums">{item.sub}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
