'use client';

import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle } from '@/app/actions/stock-details';

interface StockKeyStatsGridProps {
  data: StockDetailsBundle;
}

function formatVol(vol: number | null): string {
  if (!vol || vol <= 0) return '—';
  if (vol >= 1e7) return `${(vol / 1e7).toFixed(2)} Cr`;
  if (vol >= 1e5) return `${(vol / 1e5).toFixed(2)} L`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(1)} K`;
  return formatNumber(vol, 0);
}

export default function StockKeyStatsGrid({ data }: StockKeyStatsGridProps) {
  const dayVolShares = data.quote.volume;
  const dayPx = data.quote.vwap || data.quote.lastPrice;
  const dayTurnoverCr =
    dayVolShares && dayVolShares > 0 && dayPx && dayPx > 0 ? (dayVolShares * dayPx) / 1e7 : null;
  const med6mCr = data.screener.medianTurnoverCr ?? data.marketQuality.medianTurnover6mCr;
  const med1yCr = data.marketQuality.medianTurnover1yCr;
  const volMax = Math.max(dayTurnoverCr ?? 0, med6mCr ?? 0, med1yCr ?? 0, 1);
  const volRatio = dayTurnoverCr !== null && med6mCr && med6mCr > 0 ? dayTurnoverCr / med6mCr : null;

  const volSubParts: string[] = [];
  if (dayVolShares && dayVolShares > 0) volSubParts.push(`${formatVol(dayVolShares)} sh`);
  if (data.quote.vwap) volSubParts.push(`VWAP ₹${formatNumber(data.quote.vwap, 0)}`);

  const row1Items: Array<{ label: string; value: string; sub?: string; tone?: string }> = [
    {
      label: 'Market Cap',
      value: data.marketCapCr ? `₹${formatNumber(data.marketCapCr, 0)} Cr` : '—',
      sub: data.amfiRank ? `AMFI Rank #${data.amfiRank}` : data.marketCapCategory ?? undefined,
    },
    {
      label: 'Open / Prev Close',
      value: data.quote.open ? `₹${formatNumber(data.quote.open, 2)}` : '—',
      sub: data.quote.previousClose ? `Prev ₹${formatNumber(data.quote.previousClose, 2)}` : undefined,
    },
  ];

  const row2Items: Array<{ label: string; value: string; sub?: string; tone?: string }> = [
    {
      label: 'Composite Score',
      value:
        data.screener.compositeScore !== null ? data.screener.compositeScore.toFixed(2) : '—',
      sub: data.screener.avgSharpe !== null ? `Avg Sharpe ${data.screener.avgSharpe.toFixed(2)}` : undefined,
      tone: 'text-primary-text',
    },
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

  return (
    <div className="glass-card panel-body">
      <h2 className="panel-title mb-3">Key Statistics</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {row1Items.map(item => (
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

        {/* Consolidated graphical Volume card (Day vs 6M Median vs 1Y Median) */}
        <div className="col-span-2 rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-dim uppercase tracking-wider">
              Volume
            </span>
            {volRatio !== null && (
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums ${
                  volRatio >= 1.2
                    ? 'bg-success/15 text-gain'
                    : volRatio < 0.7
                    ? 'bg-warning/15 text-warning-text'
                    : 'bg-highlight/[0.06] text-muted-foreground'
                }`}
              >
                {volRatio.toFixed(1)}× 6M med
              </span>
            )}
          </div>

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

          {volSubParts.length > 0 && (
            <div className="text-[10px] text-dim tabular-nums">
              {volSubParts.join(' · ')}
            </div>
          )}
        </div>

        {row2Items.map(item => (
          <div
            key={item.label}
            className="rounded-xl bg-muted/40 border border-highlight/[0.06] px-3.5 py-3 flex flex-col gap-0.5"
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
