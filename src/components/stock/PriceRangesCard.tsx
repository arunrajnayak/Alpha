'use client';

import { formatNumber } from '@/lib/format';
import type { StockDetailsBundle } from '@/app/actions/stock-details';

interface PriceRangesCardProps {
  data: StockDetailsBundle;
  livePrice: number;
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
        <span className="text-xs font-semibold text-foreground">{title}</span>
        {badge && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-glass-fill border border-border text-muted-foreground tabular-nums">
            {badge}
          </span>
        )}
      </div>

      <div className="relative h-2 rounded-full bg-raised border border-border-subtle">
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${pct}%`,
            background: 'linear-gradient(90deg, var(--loss) 0%, var(--warning-text) 45%, var(--gain) 100%)',
          }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-highlight border-2 border-card-alt shadow-md"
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

export default function PriceRangesCard({ data, livePrice }: PriceRangesCardProps) {
  const dayLow = data.quote.low;
  const dayHigh = data.quote.high;
  const lcl = data.quote.lowerCircuitLimit;
  const ucl = data.quote.upperCircuitLimit;
  const band = data.marketQuality.circuitBandPct ?? data.screener.circuitBandPct;

  return (
    <div className="glass-card panel-body space-y-5">
      <h2 className="panel-title">Price Ranges</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {dayLow && dayHigh && dayHigh > 0 && (
          <RangeBar
            title="Today's Range"
            lowLabel="Low"
            lowVal={dayLow}
            highLabel="High"
            highVal={dayHigh}
            current={livePrice}
            badge={data.quote.open ? `Open ₹${formatNumber(data.quote.open, 2)}` : undefined}
          />
        )}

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

        {lcl && ucl && ucl > lcl && (
          <RangeBar
            title="Circuit Limits"
            lowLabel="LC"
            lowVal={lcl}
            highLabel="UC"
            highVal={ucl}
            current={livePrice}
            badge={band ? `${band}% Band` : undefined}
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
    </div>
  );
}
