import type { ReactNode } from 'react';
import type { LiveDashboardData } from '@/app/actions/live';
import LiveValue from './LiveValue';

type Counts = Pick<LiveDashboardData, 'advances' | 'declines'>;
type Props = {
  data?: LiveDashboardData;
  market?: Counts | null;
  downloading?: boolean;
  privacyMode?: boolean;
  onCountEnd?: () => void;
};

function Bar() {
  return <span aria-hidden className="inline-block h-[.8em] w-3/5 max-w-24 animate-pulse rounded bg-muted align-middle" />;
}

function Split({ counts }: { counts?: Counts | null }) {
  const total = counts ? counts.advances + counts.declines : 0;
  return (
    <div aria-hidden className={`h-1 overflow-hidden rounded-full ${total ? 'bg-loss/80' : 'bg-muted'}`}>
      <div className="h-full origin-left bg-gain transition-transform"
        style={{ transform: `scaleX(${counts && total ? counts.advances / total : 0})` }} />
    </div>
  );
}

function Card({ slot, label, children, tone = 'border-border bg-card-alt' }: {
  slot: string; label: string; children: ReactNode; tone?: string;
}) {
  return (
    <div style={{ gridArea: slot }} className={`@container relative flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border p-4 tabular-nums ${tone}`}>
      <p className="text-[10px] @min-[175px]:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function Breadth({ counts, market = false }: { counts?: Counts | null; market?: boolean }) {
  const ratio = counts?.declines ? counts.advances / counts.declines : null;
  return (
    <Card slot={market ? 'market' : 'portfolio'} label={market ? 'Market Breadth' : 'Portfolio Breadth'}>
      <div key={String(!!counts)} className="grid grid-cols-2 items-center whitespace-nowrap text-xs @min-[210px]:text-base font-semibold">
        <span className="text-gain" title="Advancing">↑ {counts === undefined ? <Bar /> : counts?.advances.toLocaleString('en-IN') ?? '—'}</span>
        <span className="text-right text-loss" title="Declining">↓ {counts === undefined ? <Bar /> : counts?.declines.toLocaleString('en-IN') ?? '—'}</span>
      </div>
      {market && <span key={ratio} className="absolute inset-x-0 top-[62px] text-center text-[11px] font-semibold @min-[210px]:top-[48px]" title="NSE advance/decline ratio">
        {ratio === null ? '—' : `${ratio.toFixed(2)}×`}
      </span>}
      <Split counts={counts} />
    </Card>
  );
}

const tiers = ['large', 'mid', 'small', 'micro', 'nano'] as const;

export function MetricSlots({ data, market, downloading, privacyMode, onCountEnd }: Props) {
  const positive = (data?.dayGain ?? 0) >= 0;
  const nifty = data?.indices.find(i => i.name === 'Nifty 50' && i.currentPrice > 0);
  const basis = data?.navBasis;
  const nav = data && basis ? data.totalEquity / basis.units : null;
  const dd = nav != null && basis ? Math.min(0, (nav / basis.peak - 1) * 100) : null;
  const amount = 'h-[1.25em] text-[length:clamp(1.125rem,10cqi,1.625rem)] font-bold leading-tight';
  const animation = { downloading, fromZero: !!onCountEnd, onEnd: onCountEnd };

  return (
    <div className="live-metrics">
      <Card slot="pnl" label={data?.marketStatus === 'PRE_OPEN' ? 'Pre-Open P&L' : "Today's P&L"}
        tone={!data ? undefined : positive
          ? 'border-success/30 bg-gradient-to-br from-card-alt via-success-deep/40 to-card-alt'
          : 'border-destructive/30 bg-gradient-to-br from-card-alt via-destructive-deep/40 to-card-alt'}>
        <div key={data ? "change" : "loading"} className={`rounded-full text-center font-bold whitespace-nowrap ${privacyMode ? 'metric-value my-auto' : 'absolute top-3 right-4 w-[6.3em] py-0.5 text-base @min-[270px]:text-[19px]'} ${!data ? 'bg-muted' : positive ? 'bg-success/20 text-success-light' : 'bg-destructive/20 text-destructive-light'}`}>
          {data ? <LiveValue value={data.dayGainPercent} format="change" downloading={downloading} /> : <Bar />}
        </div>
        {!privacyMode && <>
          <h2 key={String(!!data)} className={`metric-value whitespace-nowrap ${positive ? 'text-gain' : 'text-loss'}`}>
            {data ? <LiveValue value={data.dayGain} format="pnl" {...animation} /> : <Bar />}
          </h2>
          <div key={data ? "equity" : "pending"} className="grid grid-cols-[auto_1fr] items-center border-t border-highlight/10 pt-2 text-sm">
            <span className="text-muted-foreground">Total Equity</span>
            <span className="text-right font-semibold @min-[280px]:text-base">
              {data ? <LiveValue value={data.totalEquity} format="equity" {...animation} /> : <Bar />}
            </span>
          </div>
        </>}
      </Card>
      <Card slot="nav" label="Live NAV">
        <div className={amount}>{!data ? <Bar /> : nav?.toFixed(2) ?? '—'}</div>
      </Card>
      <Card slot="dd" label="Live DD">
        <div className={`${amount} ${dd && dd < 0 ? 'text-loss' : ''}`}>
          {!data ? <Bar /> : dd == null ? '—' : `${dd.toFixed(2)}%`}
        </div>
      </Card>
      <Card slot="nifty" label="Nifty 50" tone="border-primary/20 bg-gradient-to-br from-card-alt to-primary/10">
        <div key={String(!!data)} className="flex flex-col gap-1 @min-[175px]:flex-row @min-[175px]:items-center justify-between">
          <div className={`${amount} flex-1`}>{!data ? <Bar /> : nifty ? <LiveValue value={nifty.currentPrice} format="index" downloading={downloading} /> : '—'}</div>
          <span className={`w-[6em] rounded-full py-0.5 text-center text-xs @min-[220px]:text-sm font-bold ${!nifty ? 'bg-muted' : nifty.percentChange >= 0 ? 'bg-success/15 text-gain' : 'bg-destructive/15 text-loss'}`}>
            {!data ? <Bar /> : nifty ? <LiveValue value={nifty.percentChange} format="percent" downloading={downloading} /> : '—'}
          </span>
        </div>
      </Card>
      <Breadth counts={market} market />
      <Breadth counts={data} />
      <Card slot="caps" label="Breadth by MCap">
        <div key={String(!!data)} className="grid grid-cols-5 gap-2 text-center text-[11px]">
          {tiers.map(tier => {
            const counts = data?.breadthByCategory[tier];
            return <div key={tier} className="space-y-0.5">
              <div className="capitalize text-muted-foreground">{tier}</div>
              <div className="font-semibold" title="Advancing / declining">
                {counts ? <><span className="text-gain">{counts.advances}</span> / <span className="text-loss">{counts.declines}</span></> : <Bar />}
              </div>
              <Split counts={counts} />
            </div>;
          })}
        </div>
      </Card>
    </div>
  );
}
