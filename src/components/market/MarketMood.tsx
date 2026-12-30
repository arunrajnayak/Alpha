'use client';

import MarketMoodSkeleton from '@/components/market/MarketMoodSkeleton';
import Skeleton from '@/components/ui/Skeleton';
import { useEffect, useId, useRef, useState } from 'react';
import styles from './MarketMood.module.css';
import { MOOD_TTL, type MoodReading } from '@/lib/live-mood';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchMarketMood, fetchMoodBenchmark } from '@/app/actions/market-mood';
import { moodComparison, moodPeriods, moodZone, moodZones, type MarketMood } from '@/lib/market-mood';

const tones = {
  'Risk-Off': 'var(--loss)',
  Cautious: 'var(--accent-amber)',
  Neutral: 'var(--focus)',
  Bullish: 'var(--accent-cyan)',
  'Risk-On': 'var(--gain)',
};

export const moodKey = ['market', 'mood'] as const;

function useMood(panel = false) {
  return useQuery({
    queryKey: moodKey,
    queryFn: () => fetchMarketMood(),
    staleTime: query => query.state.data?.status === 'confirmed' ? 5 * 60_000 : 60_000,
    refetchInterval: query => panel && query.state.data?.status !== 'confirmed' ? 60_000 : 15 * 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

function liveTime(data: MoodReading | null | undefined, error: boolean) {
  if (error || data?.status !== 'live' || data.stale || !data.asOf) return null;
  return new Date(data.asOf).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true,
  }) + ' IST';
}

function dateLabel(date: string) {
  return new Date(date).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function MarketMoodIcon({ className }: { className: string }) {
  const { data, isError, isPending } = useMood();
  if (isPending) return <span aria-hidden="true" className={`${className} ${styles.iconSkeleton} motion-safe:animate-pulse`} />;
  const current = data && !data.stale && !isError ? data : null;
  const label = current
    ? `MMI ${current.score}/100 · ${moodZone(current.score)}${liveTime(current, isError) ? ' · Live' : ''}`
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

// Dismiss a pinned history tooltip even when a touch does not move focus.
function usePreview() {
  const root = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState<{ index: number; anchor?: number } | null>(null);
  const open = value !== null;
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setValue(null);
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setValue(null);
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', dismiss);
    };
  }, [open]);
  return [root, value, setValue] as const;
}

function MoodDial({ score, raw, prevRaw }: { score: number; raw: number; prevRaw: number | null }) {
  const zone = moodZone(score);
  const delta = prevRaw !== null ? raw - prevRaw : null;
  const point = (degrees: number, radius: number) => {
    const radians = degrees * Math.PI / 180;
    return { x: 140 + Math.sin(radians) * radius, y: 132 - Math.cos(radians) * radius };
  };

  return (
    <div className={styles.gauge} style={{ color: tones[zone] }}>
      <svg viewBox="0 0 280 212" className={styles.dial}
        role="meter" aria-label="Market mood" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={score} aria-valuetext={`${score} out of 100, ${zone}`}>
        <g aria-hidden="true" textAnchor="middle">
          {[0, 20, 40, 60, 80, 100].map(value => (
            <text key={value} {...point(value * 2.3 - 115, 85)} dy=".35em"
              fontSize="10.5" fontWeight="500" fill="var(--axis)">{value}</text>
          ))}
          <g className={styles.pointer} style={{ transform: `rotate(${score * 2.3 - 115}deg)`, color: tones[zone] }}>
            <circle cx="140" cy="24" r="9" stroke="var(--bg-secondary)" strokeWidth="6" fill="none" />
            <circle cx="140" cy="24" r="8" stroke="var(--highlight)" strokeWidth="3.5" fill="none" />
          </g>
          <text x="39" y="201" fill="var(--text-secondary)" fontSize="11">Risk-Off</text>
          <text x="239" y="201" fill="var(--text-secondary)" fontSize="11">Risk-On</text>
        </g>
      </svg>
      <div className={styles.reading}>
        <strong aria-hidden="true">{score}</strong>
        <span aria-hidden="true">{zone}</span>
        <small aria-hidden="true" className="text-muted-foreground">
          {raw.toFixed(1)}
          {delta !== null && (
            <>
              {' · '}
              <b className={`font-medium ${changeTone(Math.round(delta * 10))}`}>{signed(delta, 1)}</b>
            </>
          )}
        </small>
      </div>
    </div>
  );
}

function changeTone(value: number) {
  return value > 0 ? 'text-gain' : value < 0 ? 'text-loss' : 'text-subtle';
}

function signed(value: number, decimals = 0) {
  return value.toLocaleString('en-IN', { signDisplay: 'exceptZero', minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function MoodTrend({ trend, range, nifty, live }: Pick<MoodReading, 'trend' | 'nifty'> & { live: boolean; range: keyof typeof moodPeriods }) {
  const [plot, preview, setPreview] = usePreview();
  const drag = useRef<{ id: number; anchor: number; x: number } | null>(null);
  const benchmark = useQuery({
    queryKey: ['market', 'nifty50', trend.at(-1)?.date, !!nifty],
    queryFn: () => fetchMoodBenchmark(),
    enabled: preview?.anchor != null,
    staleTime: 15 * 60_000,
    retry: 1,
  });
  const id = useId();
  const rows = trend.slice(-moodPeriods[range]);
  const end = rows.length - 1;
  if (end < 1) return null;
  const index = Math.min(preview?.index ?? end, end);
  const anchor = preview?.anchor;
  const comparison = anchor != null && rows[anchor] && anchor !== index
    ? moodComparison(rows[anchor], rows[index], nifty ? { ...benchmark.data, [rows[end].date]: nifty } : benchmark.data ?? {}) : null;
  function position(event: React.PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.round(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * end);
  }
  const midpoint = ((anchor ?? index) + index) * 50 / end;
  const active = rows[index];
  const prior = trend[trend.length - rows.length + index - 1];
  const delta = prior ? active.score - prior.score : null;
  const zone = moodZone(active.score);
  const line = rows.map(({ score }, i) => `${i * 600 / end},${200 - score * 2}`).join(' ');
  const left = index * 100 / end + '%';
  const top = 100 - active.score + '%';
  return (
    <div className={styles.history}>
      <div ref={plot} className={`relative ${styles.plot}`}>
        {moodZones.map(({ name }, i) => (
          <div key={name} className={styles.band} style={{ bottom: i * 20 + '%', background: tones[name] }} />
        ))}
        {[100, 80, 60, 40, 20, 0].map(y => (
          <div key={y} className="absolute w-full border-t border-dashed border-border" style={{ top: 100 - y + '%' }}>
            <span className="absolute right-full mr-2 -translate-y-1/2 text-[10px] text-muted-foreground">{y}</span>
          </div>
        ))}
        {comparison && anchor != null && (
          <div className={styles.selection} style={{
            left: Math.min(anchor, index) * 100 / end + '%',
            color: comparison.points > 0 ? 'var(--gain)' : comparison.points < 0 ? 'var(--loss)' : 'var(--focus)',
            width: Math.abs(index - anchor) * 100 / end + '%',
          }} />
        )}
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
        {comparison && anchor != null ? (
          <>
            {[anchor, index].map(i => (
              <span key={i} className={styles.endpoint} style={{
                left: i * 100 / end + '%', top: 100 - rows[i].score + '%',
              }} />
            ))}
            <div id={id + 'comparison'} role="tooltip" className={`${styles.tooltip} ${styles.comparison}`} style={{
              left: `clamp(0px, calc(${midpoint}% - var(--tip-width) / 2), 100% - var(--tip-width))`,
              ...(comparison.start.score + comparison.finish.score > 115 ? { bottom: 3 } : { top: 3 }),
            }}>
              <header>
                <span>{dateLabel(comparison.start.date)} – {dateLabel(comparison.finish.date)}</span>
                <span>MMI <b className={changeTone(comparison.points)}>{signed(comparison.points)} pts</b></span>
              </header>
              <section aria-live="polite">
                <span>Nifty 50</span>
                {comparison.nifty ? (
                  <b className={changeTone(comparison.nifty.points)}>
                    {signed(comparison.nifty.points, 2)} pts ({signed(comparison.nifty.percent, 2)}%)
                  </b>
                ) : benchmark.isPending ? (
                  <Skeleton className={styles.pendingClose} width={114} height={11} role="status" aria-label="Loading Nifty 50 change" />
                ) : 'Unavailable'}
              </section>
            </div>
          </>
        ) : (
          <>
            <div className="absolute inset-y-0 border-l border-dashed border-subtle/50" style={{ left }} />
            <div className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-primary" style={{ left, top, background: tones[zone] }}>
              {live && preview === null && <span className={`absolute -inset-0.5 rounded-full bg-primary ${styles.beacon}`} />}
            </div>
          </>
        )}
        {live && <span aria-label="Provisional MMI" className="absolute right-0 size-3 translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-dashed border-foreground pointer-events-none"
          style={{ top: 100 - rows[end].score + '%' }} />}
        {preview && !comparison && (
          <div role="tooltip" className={styles.tooltip} style={{
            left: `clamp(0px, calc(${left} - var(--tip-width) / 2), 100% - var(--tip-width))`,
            ...(active.score < 50 ? { bottom: `calc(${active.score}% + 12px)` } : { top: `calc(${top} + 12px)` }),
          }}>
            <header>
              <span>{dateLabel(active.date)}{nifty && index === end ? ' · Provisional' : ''}</span>
              {delta !== null && <span className={changeTone(delta)}>{signed(delta)} pts<span className="sr-only"> vs prior session</span></span>}
            </header>
            <div style={{ color: tones[zone] }}><strong>{active.score}</strong> {zone}</div>
          </div>
        )}
        <div role="slider" tabIndex={0} aria-label="Mood history. Drag or use Shift and arrow keys to compare sessions."
          aria-describedby={comparison ? id + 'comparison' : undefined}
          aria-valuemin={0} aria-valuemax={end} aria-valuenow={index}
          aria-valuetext={`${dateLabel(active.date)}, ${active.score} ${zone}`}
          className={styles.scrubber}
          onFocus={() => setPreview(current => current ?? { index: end })}
          onBlur={() => { if (!comparison) setPreview(null); }}
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const at = position(e);
            drag.current = { id: e.pointerId, anchor: at, x: e.clientX };
            setPreview({ index: at });
          }}
          onPointerMove={e => {
            if (!e.isPrimary) return;
            if (drag.current?.id === e.pointerId) {
              if (Math.abs(e.clientX - drag.current.x) >= 4) {
                setPreview({ index: position(e), anchor: drag.current.anchor });
              }
            } else if (!comparison && e.pointerType === 'mouse') {
              setPreview({ index: position(e) });
            }
          }}
          onPointerUp={e => {
            const from = drag.current;
            if (from?.id !== e.pointerId) return;
            drag.current = null;
            const at = position(e);
            const moved = at !== from.anchor && Math.abs(e.clientX - from.x) >= 4;
            setPreview(moved ? { index: at, anchor: from.anchor } : { index: at });
          }}
          onPointerCancel={() => { drag.current = null; setPreview(null); }}
          onPointerLeave={e => {
            if (e.pointerType === 'mouse' && !drag.current) setPreview(current => current?.anchor == null ? null : current);
          }}
          onKeyDown={e => {
            const targets: Record<string, number> = {
              ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1,
              Home: 0, End: end,
            };
            if (e.key === 'Escape') drag.current = null;
            if (!(e.key in targets)) return;
            e.preventDefault();
            setPreview({
              index: Math.min(end, Math.max(0, targets[e.key])),
              anchor: e.shiftKey ? preview?.anchor ?? index : undefined,
            });
          }} />
        <div className="absolute inset-x-0 top-full mt-1 flex justify-between text-[10px] text-muted-foreground">
          {[0, Math.floor(end / 2), end].filter((i, n) => n !== 1 || end > 1).map(i => (
            <span key={i}>{dateLabel(rows[i].date).slice(0, -5)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface MoodTape {
  adRatio?: number;
  advPercent?: number;
  niftyChangePct?: number;
}

function tapeStatus(tape: MoodTape) {
  const ad = tape.adRatio;
  if (ad === undefined || !Number.isFinite(ad)) return null;
  if (ad < 0.5) return { label: 'Weak tape', color: 'var(--loss)' };
  if (ad < 0.85) return { label: 'Soft tape', color: 'var(--accent-amber)' };
  if (ad <= 1.25) return { label: 'Mixed tape', color: 'var(--focus)' };
  return { label: 'Broad strength', color: 'var(--gain)' };
}

function MoodFactors({ data }: { data: MarketMood }) {
  const factors = [
    { label: 'Trend breadth', value: data.participation, weight: 50, color: 'var(--accent-cyan)', meta: `${data.participation.toFixed(1)}%` },
    { label: '52W NH−NL rank', value: data.nhNlRank, weight: 30, color: 'var(--accent-blue)', meta: `${signed(data.netNhNl52w, 1)}` },
    { label: 'Vol calm (EWMA)', value: data.volCalmRank, weight: 20, color: 'var(--accent-violet)', meta: `${data.niftyVolEwma94.toFixed(1)}% vol` },
  ];
  return (
    <dl className="grid gap-2 sm:gap-5 sm:grid-cols-3">
      {factors.map(({ label, value, weight, color, meta }, i) => (
        <div key={label} className="text-xs">
          <dt className="flex items-baseline justify-between gap-2 text-subtle">
            <span>{label} <span className="ml-1 text-[10px] text-muted-foreground">× {weight}%</span></span>
            <strong className="tabular-nums text-foreground">
              {value.toFixed(0)} <span className="font-normal text-[10px] text-muted-foreground">({meta})</span>
            </strong>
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

function TodayTape({ tape }: { tape: MoodTape }) {
  const status = tapeStatus(tape);
  const hasAny =
    Number.isFinite(tape.adRatio) ||
    Number.isFinite(tape.advPercent) ||
    Number.isFinite(tape.niftyChangePct);
  if (!hasAny) return null;
  return (
    <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs text-subtle tabular-nums">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-muted-foreground font-medium">Today&apos;s tape</span>
        {Number.isFinite(tape.adRatio) && (
          <span>A/D <strong className="text-foreground">{tape.adRatio!.toFixed(2)}</strong></span>
        )}
        {Number.isFinite(tape.advPercent) && (
          <span>Adv <strong className="text-foreground">{tape.advPercent!.toFixed(0)}%</strong></span>
        )}
        {Number.isFinite(tape.niftyChangePct) && (
          <span>
            Nifty{' '}
            <strong className={changeTone(tape.niftyChangePct!)}>
              {signed(tape.niftyChangePct!, 2)}%
            </strong>
          </span>
        )}
      </div>
      {status && (
        <span className={styles.tapePill} style={{ color: status.color }}>
          {status.label}
        </span>
      )}
    </div>
  );
}

export default function MarketMoodPanel({ tape }: { tape?: MoodTape }) {
  const { data, isPending, isError } = useMood(true);
  const client = useQueryClient();
  useEffect(() => {
    if (data?.status !== 'live' || !data.asOf) return;
    const timer = setTimeout(() => {
      client.setQueryData<MoodReading>(moodKey, current =>
        current?.asOf === data.asOf && current?.status === 'live' ? { ...current, status: 'delayed' } : current);
    }, Math.max(0, data.asOf + MOOD_TTL - Date.now()));
    return () => clearTimeout(timer);
  }, [client, data?.asOf, data?.status]);
  const [range, setRange] = useState<keyof typeof moodPeriods>('1Y');
  const updated = liveTime(data, isError);
  if (isPending) return <MarketMoodSkeleton />;
  return (
    <section id="mood" aria-labelledby="mood-title" className="glass-card panel-body scroll-mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-border-subtle">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="p-1.5 rounded-lg bg-muted/60 text-foreground border border-border-subtle">
            <MarketMoodIcon className="w-3.5 h-3.5" />
          </div>
          <h2 id="mood-title" className="font-semibold text-base md:text-lg text-foreground tracking-tight">
            Market Mood Indicator <span className="text-muted-foreground font-normal">(MMI)</span>
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {updated && (
            <span className="text-xs" style={{ color: 'var(--gain)' }} title={`Updated ${updated}`}>
              <span aria-hidden="true">● </span>Live
            </span>
          )}
          {data && data.trend.length > 1 && (
            <div className="flex rounded-lg border border-border-subtle bg-card-alt/70 p-0.5 text-xs" role="group" aria-label="History length">
              {(Object.keys(moodPeriods) as Array<keyof typeof moodPeriods>).map(period => (
                <button key={period} type="button" aria-pressed={range === period}
                  onClick={() => { setRange(period); }}
                  className={`rounded-md px-2 py-1 font-medium text-muted-foreground hover:text-foreground ${styles.period}`}>
                  {period}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {data ? (
        <>
          <div className={`my-3 sm:my-5 grid items-center gap-3 sm:gap-6 lg:gap-12 ${styles.charts}`}>
            <MoodDial score={data.score} raw={data.raw} prevRaw={data.prevRaw} />
            <MoodTrend key={data.date + range} trend={data.trend} nifty={data.nifty} live={!!updated} range={range} />
          </div>
          <MoodFactors data={data} />
          {tape && <TodayTape tape={tape} />}
        </>
      ) : <p className="mt-2 text-sm text-muted-foreground">MMI unavailable. At least 253 daily readings covering 500 or more stocks are required.</p>}
    </section>
  );
}
