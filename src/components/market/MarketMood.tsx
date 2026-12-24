'use client';

import { useId, useState } from 'react';
import styles from './MarketMood.module.css';
import { useQuery } from '@tanstack/react-query';
import { fetchMarketMood } from '@/app/actions/market-mood';
import { moodZone, type MarketMood } from '@/lib/market-mood';

const tones = {
  'Value zone': 'var(--gain)',
  Cautious: 'var(--accent-cyan)',
  Neutral: 'var(--focus)',
  Optimistic: 'var(--accent-amber)',
  Overheated: 'var(--loss)',
};

export const moodKey = ['market', 'mood'] as const;

function useMood() {
  return useQuery({
    queryKey: moodKey,
    queryFn: () => fetchMarketMood(),
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

function dateLabel(date: string) {
  return new Date(date).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function MarketMoodIcon({ className }: { className: string }) {
  const { data, isError } = useMood();
  const current = data && !data.stale && !isError ? data : null;
  const label = current
    ? `MMI ${current.score}/100 · ${moodZone(current.score)} · ${dateLabel(current.date)}`
    : 'Daily MMI unavailable';
  return (
    <svg className={className} viewBox="0 0 24 24" role="img" aria-label={label}
      style={{ color: current ? tones[moodZone(current.score)] : undefined }}>
      <title>{label}</title>
      <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <path d="M2.6 17a10 10 0 1 1 18.8 0" />
        {current && <path d="M12 14V7" transform={`rotate(${current.score * 2 - 100} 12 14)`} />}
      </g>
      <circle cx="12" cy="14" r="2.25" fill="currentColor" />
    </svg>
  );
}

function MoodDial({ score }: { score: number }) {
  const zone = moodZone(score);
  const color = tones[zone];
  const point = (degrees: number, r: number) => {
    const radians = degrees * Math.PI / 180;
    return [140 + Math.sin(radians) * r, 132 - Math.cos(radians) * r].join(' ');
  };
  return (
    <svg viewBox="0 0 280 208" className={`mx-auto w-full ${styles.dial}`}
      style={{ color }} role="meter" aria-label="Market mood" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={score} aria-valuetext={`${score} · ${zone}`}>
      {Object.values(tones).map((tone, i) => {
        const start = -115 + i * 46;
        return <path key={tone} d={`M${point(start + 1.4, 108)} A108 108 0 0 1 ${point(start + 44.6, 108)}`}
          stroke={tone} strokeWidth="12" fill="none" style={{ filter: `drop-shadow(0 0 6px color-mix(in srgb, ${tone} 40%, transparent))` }} />;
      })}
      {Array.from({ length: 51 }, (_, i) => {
        const angle = -115 + i * 4.6;
        return <path key={i} d={`M${point(angle, 96)} L${point(angle, i % 5 ? 92 : 86)}`}
          stroke={i % 5 ? 'var(--axis-secondary)' : 'var(--subtle)'} strokeWidth={i % 5 ? 1 : 2} />;
      })}
      <g className={styles.pointer} style={{ transform: `rotate(${score * 2.3 - 115}deg)` }}>
        <circle cx="140" cy="24" r="10" fill="var(--inset)" stroke="var(--highlight)" strokeWidth="3" />
        <circle cx="140" cy="24" r="5" fill="currentColor" />
      </g>
      <g textAnchor="middle">
        <text x="140" y="130" fill="var(--foreground)" fontSize="56" fontWeight="750" letterSpacing="-2">{score}</text>
        <text x="140" y="155" fill="currentColor" fontSize="17" fontWeight="650">{zone}</text>
        <text x="42" y="201" fill="var(--gain)" fontSize="11">Value ≤20</text>
        <text x="233" y="201" fill="var(--loss)" fontSize="11">Overheated ≥80</text>
      </g>
    </svg>
  );
}

function MoodTrend({ trend }: Pick<MarketMood, 'trend'>) {
  const [range, setRange] = useState(90);
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const rows = trend.slice(-range);
  const end = rows.length - 1;
  if (end < 1) return null;
  const index = hover === null ? end : Math.min(hover, end);
  const active = rows[index];
  const delta = rows[end].score - rows[end - 1].score;
  const line = rows.map(({ score }, i) => `${i * 600 / end},${200 - score * 2}`).join(' ');
  const left = index * 100 / end + '%';
  const top = 100 - active.score + '%';
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Mood history</h3>
        <div className="flex rounded-lg border border-border-subtle bg-card-alt/70 p-0.5 text-xs" role="group" aria-label="History length">
          {[10, 30, 90].filter((n, i, options) => !i || trend.length > options[i - 1]).map(n => (
            <button key={n} type="button" aria-pressed={range === n || (range > trend.length && n >= trend.length)}
              onClick={() => { setRange(n); setHover(null); }}
              className={`rounded-md px-2 py-1 font-medium text-muted-foreground hover:text-foreground ${styles.period}`}>
              {Math.min(n, trend.length)}D
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>{dateLabel(active.date)} · <b style={{ color: tones[moodZone(active.score)] }}>{active.score} {moodZone(active.score)}</b></span>
        {hover === null && <span>{delta > 0 ? '+' : ''}{delta} pts vs prior</span>}
      </div>
      <div className={`relative ${styles.plot}`}>
        <div className="absolute inset-x-0 top-0 h-1/5 bg-gradient-to-b from-loss/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-1/5 bg-gradient-to-t from-gain/10 to-transparent" />
        {[100, 80, 50, 20, 0].map(y => (
          <div key={y} className="absolute w-full border-t border-dashed border-border" style={{ top: 100 - y + '%' }}>
            <span className="absolute right-full mr-2 -translate-y-1/2 text-[10px] text-muted-foreground">{y}</span>
          </div>
        ))}
        <svg key={range} className={`absolute size-full overflow-visible ${styles.trace}`} viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
              <stop stopColor="var(--accent-cyan)" stopOpacity=".42" />
              <stop offset="1" stopColor="var(--accent-blue)" stopOpacity=".02" />
            </linearGradient>
            <linearGradient id={id + 'stroke'}>
              <stop stopColor="var(--accent-violet)" /><stop offset=".5" stopColor="var(--focus)" /><stop offset="1" stopColor="var(--accent-cyan)" />
            </linearGradient>
          </defs>
          <polygon points={`0,200 ${line} 600,200`} fill={`url(#${id})`} />
          <polyline points={line} fill="none" stroke={`url(#${id}stroke)`} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <div className="absolute inset-y-0 border-l border-dashed border-subtle/50" style={{ left }} />
        <div className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-primary" style={{ left, top }}>
          {hover === null && <span className={`absolute -inset-0.5 rounded-full bg-primary ${styles.beacon}`} />}
        </div>
        <input type="range" min={0} max={end} value={index} aria-label="Explore daily market mood"
          aria-valuetext={`${dateLabel(active.date)}, ${active.score} ${moodZone(active.score)}`}
          className="absolute inset-0 h-full w-full cursor-crosshair opacity-0"
          onChange={e => setHover(Number(e.target.value))}
          onPointerMove={e => {
            const box = e.currentTarget.getBoundingClientRect();
            setHover(Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * end));
          }}
          onPointerLeave={e => { if (e.pointerType === 'mouse') setHover(null); }} onBlur={() => setHover(null)} />
        <div className="absolute inset-x-0 top-full mt-1 flex justify-between text-[10px] text-muted-foreground">
          {[0, Math.floor(end / 2), end].filter((i, n) => n !== 1 || end > 1).map(i => (
            <span key={i}>{dateLabel(rows[i].date).slice(0, -5)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function MoodFactors({ data }: { data: MarketMood }) {
  const factors = [
    { label: 'Trend breadth', value: data.participation, weight: 50, color: 'var(--accent-cyan)' },
    { label: 'Breadth rank', value: data.breadthRank, weight: 25, color: 'var(--accent-blue)' },
    { label: 'Near-high rank', value: data.highsRank, weight: 25, color: 'var(--accent-violet)' },
  ];
  return (
    <dl className="grid gap-5 sm:grid-cols-3">
      {factors.map(({ label, value, weight, color }, i) => (
        <div key={label} className="text-xs">
          <dt className="flex items-baseline justify-between gap-2 text-subtle">
            <span>{label} <span className="ml-1 text-[10px] text-muted-foreground">× {weight}%</span></span>
            <strong className="tabular-nums text-foreground">{value.toFixed(1)}{i ? ' / 100' : '%'}</strong>
          </dt>
          <dd className="mt-2 h-1.5 rounded-full bg-muted">
            <div className={`h-full rounded-full ${styles.bar}`} style={{
              width: value + '%', animationDelay: i * 100 + 'ms', background: color, boxShadow: `0 0 10px color-mix(in srgb, ${color} 35%, transparent)`,
            }} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function MarketMoodPanel() {
  const { data, isPending, isError } = useMood();
  const zone = data && moodZone(data.score);
  return (
    <section id="mood" aria-labelledby="mood-title" className="glass-card panel-body scroll-mt-4">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 id="mood-title" className="panel-title">Market Mood Indicator <span className="text-muted-foreground">(MMI)</span></h2>
        {data && <div className="text-xs text-muted-foreground">
          {(data.stale || isError) && <span className="text-warning-text">Outdated · </span>}
          {data.stocks.toLocaleString('en-IN')} NSE stocks · Daily · {dateLabel(data.date)}
        </div>}
      </div>
      {data && zone ? (
        <>
          <div className={`my-5 grid items-center gap-6 lg:gap-12 ${styles.charts}`}>
            <MoodDial score={data.score} />
            <MoodTrend trend={data.trend} />
          </div>
          <MoodFactors data={data} />
          <details className="mt-5 border-t border-border-subtle pt-3 text-xs leading-relaxed text-muted-foreground">
            <summary className="cursor-pointer font-medium text-primary-text">How to read this score</summary>
            <p className="mt-2">Each eligible NSE stock counts equally. Half the score is the average share above the 20, 50 and 200-day moving averages. The other half splits equally between the percentile ranks of that breadth and the share within 10% of an all-time high ({data.nearHighs}%). Both use the prior 120 observations.</p>
            <p className="mt-1">Coverage ranged from {data.minCoverage.toLocaleString('en-IN')} to {data.maxCoverage.toLocaleString('en-IN')} stocks in that window. Changes in eligible stocks can shift the ranks.</p>
            <p className="mt-1">0–20 suggests possible overselling, 21–39 caution, 40–60 neutral sentiment, 61–79 optimism and 80–100 overheating. Value refers to price weakness. This measure cannot establish fair value or predict a reversal.</p>
          </details>
        </>
      ) : <p className="mt-2 text-sm text-muted-foreground">{isPending ? 'Loading daily mood…' : 'MMI unavailable. At least 121 daily readings covering 500 or more stocks are required.'}</p>}
    </section>
  );
}
