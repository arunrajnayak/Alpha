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
  const items: Array<{ label: string; value: string; sub?: string; tone?: string }> = [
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
    {
      label: 'Day Volume',
      value: (() => {
        const vol = data.quote.volume;
        const px = data.quote.vwap || data.quote.lastPrice;
        if (!vol || vol <= 0 || !px || px <= 0) return '—';
        return `₹${((vol * px) / 1e7).toFixed(1)} Cr`;
      })(),
      sub: (() => {
        const parts: string[] = [];
        if (data.quote.volume && data.quote.volume > 0) parts.push(formatVol(data.quote.volume));
        if (data.quote.vwap) parts.push(`VWAP ₹${formatNumber(data.quote.vwap, 0)}`);
        return parts.length > 0 ? parts.join(' · ') : undefined;
      })(),
    },
    {
      label: 'Median Volume (6M)',
      value: (() => {
        const val = data.screener.medianTurnoverCr ?? data.marketQuality.medianTurnover6mCr;
        return val !== null ? `₹${val.toFixed(1)} Cr` : '—';
      })(),
      sub:
        data.marketQuality.medianTurnover1yCr !== null
          ? `1Y: ₹${data.marketQuality.medianTurnover1yCr.toFixed(1)} Cr/d`
          : 'Momo filter ≥ ₹1 Cr/d',
    },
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
          // Symmetric NSE band half-width %: (UC - LC) / (UC + LC) * 100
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

  return (
    <div className="glass-card panel-body">
      <h2 className="panel-title mb-3">Key Statistics</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map(item => (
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
