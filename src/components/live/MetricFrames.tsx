import type { ReactNode } from 'react';
import type { IntradayBreadthPoint } from '@/app/actions/market-breadth';
import type { LiveDashboardData } from '@/app/actions/live';
import * as motion from 'motion/react-client';
import { cardContentVariants, timings } from '@/lib/ui-motion';
import { ViewportCard } from '@/components/ui/CardReveals';
import AnimatedBar from '@/components/ui/AnimatedBar';
import AnimatedNumber from './AnimatedNumber';
import LiveValue from './LiveValue';

type Counts = Pick<LiveDashboardData, 'advances' | 'declines'>;
type Props = {
  data?: LiveDashboardData;
  market?: Counts | null;
  history?: IntradayBreadthPoint[] | null;
  downloading?: boolean;
  privacyMode?: boolean;
  onCountEnd?: () => void;
};

function Bar() {
  return <span aria-hidden className="inline-block h-[.8em] w-3/5 max-w-24 animate-pulse rounded bg-muted align-middle" />;
}

function Split({ counts, downloading }: { counts?: Counts | null; downloading?: boolean }) {
  const total = counts ? counts.advances + counts.declines : 0;
  const pct = counts && total ? (counts.advances / total) * 100 : 0;
  return (
    <div aria-hidden className={`h-1 overflow-hidden rounded-full ${total ? 'bg-loss/80' : 'bg-muted'}`}>
      <AnimatedBar
        targetWidth={pct}
        duration={1000}
        delay={300}
        instant={downloading}
        className="h-full bg-gain"
      />
    </div>
  );
}

function Card({ slot, label, children, backgroundImage, downloading, tone = 'border-border bg-card-alt' }: {
  slot: string; label: string; children: ReactNode; tone?: string; backgroundImage?: string; downloading?: boolean;
}) {
  return (
    <ViewportCard
      instant={downloading}
      data-motion-section
      style={{ gridArea: slot, backgroundImage }}
      className={`@container relative flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border p-4 tabular-nums ${tone}`}
    >
      <p className="text-[10px] @min-[175px]:text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      {children}
    </ViewportCard>
  );
}

function IntradayRatio({ market, history }: Pick<Props, 'market' | 'history'>) {
  const points = (history ?? []).filter(point => point.declines > 0);
  const ratios = points.map(point => point.advances / point.declines);
  const ratio = market ? (market.declines ? market.advances / market.declines : null) : ratios.at(-1);
  const loadingRatio = market === undefined && history === undefined;
  const first = points[0];
  const last = points.at(-1);
  const start = first ? Date.parse(first.timestamp) : 0;
  const duration = last ? Date.parse(last.timestamp) - start : 0;
  const low = Math.min(...ratios);
  const high = Math.max(...ratios);
  const y = (value: number) => high === low ? 28 : 52 - 48 * (value - low) / (high - low);
  const crossesParity = low < 1 && high >= 1;
  const parityY = y(1);
  const lastY = y(ratios[ratios.length - 1]);
  const line = points.map((point, i) => {
    const x = 3 + 234 * (Date.parse(point.timestamp) - start) / (duration || 1);
    return `${x.toFixed(2)},${y(ratios[i]).toFixed(2)}`;
  }).join(' ');

  return (
    <div className="h-[105px] border-t border-highlight/10 pt-2">
      <div className="flex h-6 items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">NSE A/D ratio</span>
        <span key={loadingRatio ? 'loading' : ratio} className={`w-16 text-right text-sm font-semibold ${ratio == null ? 'text-muted-foreground' : ratio >= 1 ? 'text-gain' : 'text-loss'}`}>
          {loadingRatio ? <Bar /> : ratio == null ? '—' : `${ratio.toFixed(2)}×`}
        </span>
      </div>
      {last && duration > 0 ? (
        <div className={ratios[ratios.length - 1] >= 1 ? 'text-gain' : 'text-loss'}>
          <div className="relative h-14 w-full">
            <svg className="h-full w-full" viewBox="0 0 240 56" preserveAspectRatio="none" role="img"
              aria-label={`Intraday NSE advance/decline ratio, low ${low.toFixed(2)}, high ${high.toFixed(2)}`}>
              <defs>
                {crossesParity && (
                  <linearGradient id="nse-ratio-line" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="56">
                    <stop offset={parityY / 56} stopColor="var(--gain)" />
                    <stop offset={parityY / 56} stopColor="var(--loss)" />
                  </linearGradient>
                )}
                <linearGradient id="nse-ratio-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".24" />
                  <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              {crossesParity && <path d={`M3 ${parityY} H237`} stroke="var(--muted-foreground)" strokeDasharray="3 4" opacity=".5" />}
              <polygon points={`3,56 ${line} 237,56`} fill="url(#nse-ratio-fill)" />
              <polyline points={line} fill="none" stroke={crossesParity ? 'url(#nse-ratio-line)' : 'currentColor'} strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            <span aria-hidden className="pointer-events-none absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-current"
              style={{ left: '98.75%', top: `${(lastY / 56) * 100}%` }} />
          </div>
          <div className="flex justify-between text-[10px] leading-4 text-muted-foreground">
            <span>{first.time}</span><span>{last.time}</span>
          </div>
        </div>
      ) : history === undefined ? (
        <div aria-hidden className="animate-pulse">
          <svg className="h-14 w-full text-muted" viewBox="0 0 240 56" preserveAspectRatio="none">
            <path
              d="M3 36 L34 32 L68 38 L104 26 L138 30 L172 20 L206 24 L237 18 L237 56 L3 56 Z"
              fill="currentColor"
              opacity=".45"
            />
            <path
              d="M3 36 L34 32 L68 38 L104 26 L138 30 L172 20 L206 24 L237 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity=".85"
            />
          </svg>
          <div className="flex h-4 items-center justify-between">
            <span className="h-2.5 w-9 rounded bg-muted" />
            <span className="h-2.5 w-9 rounded bg-muted" />
          </div>
        </div>
      ) : (
        <div className="flex h-[72px] items-center justify-center text-xs text-muted-foreground">
          {first ? 'Waiting for next reading' : 'No intraday data'}
        </div>
      )}
    </div>
  );
}

function PortfolioBreadth({ counts, downloading, onCountEnd }: {
  counts?: Counts; downloading?: boolean; onCountEnd?: () => void;
}) {
  const advPct = counts ? 100 * counts.advances / (counts.advances + counts.declines || 1) : 0;
  return (
    <ViewportCard
      instant={downloading}
      data-motion-section
      style={{ gridArea: 'portfolio' }}
      className="@container relative min-w-0 rounded-xl border border-border shadow-xl overflow-hidden bg-gradient-to-b from-destructive-dark/80 to-destructive-deep/60"
    >
      <div className="live-metric-loop pointer-events-none absolute inset-0 opacity-30 z-20" style={{ background: 'linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--success) 15%, transparent) 50%, transparent 100%)', animation: 'metricShimmer var(--metric-cycle) ease-in-out infinite' }} />
      <div
        aria-hidden
        className="absolute bottom-0 left-1/2 -translate-x-1/2 w-32 h-32 rounded-full pointer-events-none z-0"
        style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--success) 24%, transparent) 0%, transparent 70%)' }}
      />
      {/* Move the liquid without reflowing the wave or the count labels. */}
      <motion.div
          aria-hidden
          className="absolute inset-0"
          variants={{
            hidden: { y: '100%' },
            visible: { y: `${100 - advPct}%`, transition: { duration: timings.breadth, ease: 'easeOut' } },
            instant: { y: `${100 - advPct}%`, transition: { duration: 0 } },
          }}
      >
          <svg className="live-metric-loop absolute -top-3 left-0 w-[200%] h-6" viewBox="0 0 1200 30" preserveAspectRatio="none" style={{ animation: 'metricWave var(--metric-cycle) ease-in-out infinite' }}>
              <path d="M0,15 C150,30 350,0 600,15 C850,30 1050,0 1200,15 L1200,30 L0,30 Z" fill="url(#liquidGradient)" />
              <defs><linearGradient id="liquidGradient" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stopColor="color-mix(in srgb, var(--gain) 90%, transparent)" /><stop offset="100%" stopColor="color-mix(in srgb, var(--success) 95%, transparent)" /></linearGradient></defs>
          </svg>
          <div className="absolute top-[11px] left-0 right-0 bottom-0 bg-gradient-to-b from-gain/90 via-success/95 to-success-strong" />
      </motion.div>
      <p className="relative px-3 pt-4 text-[10px] @min-[175px]:text-[11px] font-medium text-foreground/80 uppercase tracking-wide drop-shadow-md">Portfolio Breadth</p>
      {(['advances', 'declines'] as const).map(key => {
        const advancing = key === 'advances';
        return (
          <div key={key} className={`absolute drop-shadow-md ${advancing ? 'bottom-3 left-3 @min-[210px]:left-4 text-foreground' : 'top-8 right-3 @min-[210px]:right-4 text-right text-caution-100'}`}>
            <div className="h-[36px] text-[26px] font-bold leading-none">
              {counts ? <LiveValue value={counts[key]} format="count" downloading={downloading} fromZero={!!onCountEnd} onEnd={onCountEnd} /> : <Bar />}
            </div>
            <p className="text-[13px] @min-[210px]:text-sm font-semibold">{advancing ? 'Advancing' : 'Declining'}</p>
          </div>
        );
      })}
    </ViewportCard>
  );
}

function MetricValue({ value, percent = false, downloading }: {
  value: number | null; percent?: boolean; downloading?: boolean;
}) {
  if (value == null) return '—';
  // Flash only when the rounded value changes.
  return <AnimatedNumber value={Number(value.toFixed(2))} format={percent ? fixedPercent : fixedTwo}
    glowOnly downloading={downloading} />;
}

function metricGradient(color: 'success' | 'destructive', opacity: number) {
  return `linear-gradient(120deg, transparent 5%, color-mix(in srgb, var(--${color}) ${opacity}%, transparent))`;
}

const fixedTwo = (value: number) => value.toFixed(2);
const fixedPercent = (value: number) => fixedTwo(value) + '%';
const tiers = ['large', 'mid', 'small', 'micro', 'nano'] as const;

export function MetricSlots({ data, market, history, downloading, privacyMode, onCountEnd }: Props) {
  const visibleTiers = data ? tiers.filter(tier => {
    const counts = data.breadthByCategory[tier];
    return counts && (counts.advances > 0 || counts.declines > 0);
  }) : tiers;
  const positive = (data?.dayGain ?? 0) >= 0;
  const nifty = data?.indices.find(i => i.name === 'Nifty 50' && i.currentPrice > 0);
  const basis = data?.navBasis;
  const nav = data && basis ? (data.totalEquity - basis.netFlow) / basis.units : null;
  const dd = nav != null && basis ? Math.min(0, (nav / basis.peak - 1) * 100) : null;
  const dailyReturn = data?.dayGainPercent ?? 0;
  const navGradient = nav == null || !dailyReturn ? undefined
    : metricGradient(dailyReturn > 0 ? 'success' : 'destructive', 18);
  // Limit the tint to keep the number legible even in a deep drawdown.
  const ddGradient = dd != null && dd < 0
    ? metricGradient('destructive', Math.min(35, 6 + Math.abs(dd))) : undefined;
  const amount = 'h-[1.25em] text-[length:clamp(1.125rem,10cqi,1.625rem)] font-bold leading-tight';
  const compactAmount = 'h-[1.2em] whitespace-nowrap text-[length:clamp(1.375rem,22cqi,1.75rem)] font-bold leading-[1.2] tracking-tight';
  const animation = { downloading, fromZero: !!onCountEnd, onEnd: onCountEnd };

  return (
    <div className="live-metrics">
      <Card slot="pnl" downloading={downloading} label={data?.marketStatus === 'PRE_OPEN' ? 'Pre-Open P&L' : "Today's P&L"}
        tone={!data ? undefined : positive
          ? 'border-success/30 bg-gradient-to-br from-card-alt via-success-deep/40 to-card-alt'
          : 'border-destructive/30 bg-gradient-to-br from-card-alt via-destructive-deep/40 to-card-alt'}>
        <div key={data ? "change" : "loading"} className={`absolute top-3 right-4 w-[6.3em] rounded-full py-0.5 text-center text-base @min-[270px]:text-xl font-bold whitespace-nowrap ${!data ? 'bg-muted' : positive ? 'bg-success/20 text-success-light' : 'bg-destructive/20 text-destructive-light'}`}>
          {data ? <LiveValue value={data.dayGainPercent} format="change" downloading={downloading} /> : <Bar />}
        </div>
        <motion.h2 variants={cardContentVariants} key={String(!!data)} className={`metric-value whitespace-nowrap ${positive ? 'text-gain' : 'text-loss'}`}>
          {!data ? <Bar /> : privacyMode ? <span className="tracking-[0.2em]" aria-label="Hidden">****</span> : <LiveValue value={data.dayGain} format="pnl" {...animation} />}
        </motion.h2>
        <div key={data ? "equity" : "pending"} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1 border-t border-highlight/10 pt-2 text-xs @min-[250px]:text-sm">
          <span className="text-muted-foreground">Total Equity</span>
          <span className="text-right font-semibold @min-[280px]:text-base">
            {!data ? <Bar /> : privacyMode ? <span className="tracking-[0.2em]" aria-label="Hidden">****</span> : <LiveValue value={data.totalEquity} format="equity" {...animation} />}
          </span>
        </div>
      </Card>
      <Card slot="nifty" downloading={downloading} label="Nifty 50" tone="border-primary/20 bg-gradient-to-br from-card-alt to-primary/10">
        <motion.div variants={cardContentVariants} key={String(!!data)} className="flex items-center justify-between gap-1">
          <div className={`${amount} flex-1`}>{!data ? <Bar /> : nifty ? <LiveValue value={nifty.currentPrice} format="index" downloading={downloading} /> : '—'}</div>
          <span className={`w-[5.5em] shrink-0 whitespace-nowrap rounded-full py-0.5 text-center text-base @min-[220px]:text-lg font-bold leading-tight ${!nifty ? 'bg-muted' : nifty.percentChange >= 0 ? 'bg-success/15 text-gain' : 'bg-destructive/15 text-loss'}`}>
            {!data ? <Bar /> : nifty ? <LiveValue value={nifty.percentChange} format="percent" downloading={downloading} /> : '—'}
          </span>
        </motion.div>
        <IntradayRatio market={market} history={history} />
      </Card>
      <Card slot="nav" downloading={downloading} label="NAV" backgroundImage={navGradient}>
        <motion.div variants={cardContentVariants} className={`${compactAmount} text-white`}>{!data ? <Bar /> : <MetricValue value={nav} downloading={downloading} />}</motion.div>
      </Card>
      <Card slot="dd" downloading={downloading} label="Drawdown" backgroundImage={ddGradient}>
        <motion.div variants={cardContentVariants} className={`${compactAmount} ${dd && dd < 0 ? 'text-loss' : ''}`}>
          {!data ? <Bar /> : <MetricValue value={dd} percent downloading={downloading} />}
        </motion.div>
      </Card>
      <PortfolioBreadth counts={data} downloading={downloading} onCountEnd={onCountEnd} />
      <Card slot="caps" downloading={downloading} label="Breadth by MCap">
        <div key={data ? visibleTiers.join("-") : "loading"} className="grid min-h-0 flex-1 auto-rows-fr pt-1 text-[11px] @min-[150px]:text-xs">
          {visibleTiers.length === 0 && (
            <p className="self-center text-center text-muted-foreground">No advances or declines</p>
          )}
          {visibleTiers.map(tier => {
            const counts = data?.breadthByCategory[tier];
            return <div key={tier} className="grid grid-cols-2 content-center items-center gap-y-1">
              <div className="capitalize text-muted-foreground">{tier}</div>
              <div className="text-right whitespace-nowrap font-semibold" title="Advancing / declining">
                {counts ? <><span className="text-gain">{counts.advances}</span> / <span className="text-loss">{counts.declines}</span></> : <Bar />}
              </div>
              <div className="col-span-2"><Split counts={counts} downloading={downloading} /></div>
            </div>;
          })}
        </div>
      </Card>
    </div>
  );
}
