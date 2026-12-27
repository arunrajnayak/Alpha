'use client';

import { useState, useSyncExternalStore } from 'react';
import { useHasMounted } from '@/hooks/useHasMounted';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import { fetchMarketHealthHistory, type MarketHealthHistoryData } from '@/app/actions/market-breadth';
import { useQuery } from '@tanstack/react-query';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faHeartPulse, faShieldHalved } from '@fortawesome/free-solid-svg-icons';

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

// DMA series config — order matches TradingView chart colors
const DMA_SERIES = [
  { key: 'pctAbove20Dma',  label: '% Above 20 DMA',  color: '#f23645' }, // Red
  { key: 'pctAbove50Dma',  label: '% Above 50 DMA',  color: '#4caf50' }, // Green
  { key: 'pctAbove100Dma', label: '% Above 100 DMA', color: '#0497a7' }, // Teal
  { key: 'pctAbove200Dma', label: '% Above 200 DMA', color: '#ff9800' }, // Orange
] as const;

function formatXAxisDate(val: string): string {
  if (!val) return '';
  const parts = val.split('-');
  if (parts.length >= 3) {
    const month = MONTH_NAMES[parseInt(parts[1], 10) - 1] || parts[1];
    const year = parts[0].slice(-2);
    return `${month} '${year}`;
  }
  return val;
}

function formatTooltipDate(val: unknown): string {
  if (typeof val !== 'string') return '';
  const parts = val.split('-');
  if (parts.length >= 3) {
    const month = MONTH_NAMES[parseInt(parts[1], 10) - 1] || parts[1];
    return `${parts[2]} ${month} ${parts[0]}`;
  }
  return val;
}

const STORAGE_KEY_DMA_VISIBILITY = 'alpha_dma_breadth_visibility';

const DEFAULT_VISIBILITY: Record<string, boolean> = {
  pctAbove20Dma: true,
  pctAbove50Dma: true,
  pctAbove100Dma: true,
  pctAbove200Dma: true,
};

let cachedVisibility: Record<string, boolean> | null = null;
const visibilityListeners = new Set<() => void>();

function getVisibilitySnapshot(): Record<string, boolean> {
  if (cachedVisibility) return cachedVisibility;
  if (typeof window === 'undefined') return DEFAULT_VISIBILITY;
  try {
    const stored = localStorage.getItem(STORAGE_KEY_DMA_VISIBILITY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (typeof parsed === 'object' && parsed !== null) {
        cachedVisibility = {
          pctAbove20Dma: typeof parsed.pctAbove20Dma === 'boolean' ? parsed.pctAbove20Dma : true,
          pctAbove50Dma: typeof parsed.pctAbove50Dma === 'boolean' ? parsed.pctAbove50Dma : true,
          pctAbove100Dma: typeof parsed.pctAbove100Dma === 'boolean' ? parsed.pctAbove100Dma : true,
          pctAbove200Dma: typeof parsed.pctAbove200Dma === 'boolean' ? parsed.pctAbove200Dma : true,
        };
        return cachedVisibility;
      }
    }
  } catch {}
  cachedVisibility = DEFAULT_VISIBILITY;
  return cachedVisibility;
}

function subscribeVisibility(callback: () => void) {
  visibilityListeners.add(callback);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY_DMA_VISIBILITY) {
      cachedVisibility = null;
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    visibilityListeners.delete(callback);
    window.removeEventListener('storage', handleStorage);
  };
}

function setVisibilityStorage(updater: (prev: Record<string, boolean>) => Record<string, boolean>) {
  const prev = getVisibilitySnapshot();
  const next = updater(prev);
  cachedVisibility = next;
  try {
    localStorage.setItem(STORAGE_KEY_DMA_VISIBILITY, JSON.stringify(next));
  } catch {}
  visibilityListeners.forEach((l) => l());
}

export default function MarketHealthDashboard({ initialData }: { initialData: MarketHealthHistoryData | null }) {
  const { data, isPending: loading } = useQuery({
    queryKey: ['market', 'health', '1Y'],
    initialData: initialData ?? undefined,
    queryFn: () => fetchMarketHealthHistory('1Y'),
    staleTime: 5 * 60_000,
  });
  const [hoveredLine, setHoveredLine] = useState<string | null>(null);
  const hasMounted = useHasMounted();
  const clientVisible = useSyncExternalStore(
    subscribeVisibility,
    getVisibilitySnapshot,
    () => DEFAULT_VISIBILITY
  );
  const visible = hasMounted ? clientVisible : DEFAULT_VISIBILITY;
  const stats = data?.currentStats;

  const regimeBadgeColor =
    stats?.regime === 'Strong Bullish'
      ? 'bg-success/10 text-gain border-success/20'
      : stats?.regime === 'Bullish'
      ? 'bg-chart-6/10 text-chart-6-text border-chart-6/20'
      : stats?.regime === 'Neutral'
      ? 'bg-warning/10 text-warning-text border-warning/20'
      : 'bg-negative/10 text-negative-text border-negative/20';

  return (
    <div className="flex flex-col gap-4 sm:gap-5 bg-card-alt/60 backdrop-blur-md border border-border rounded-2xl p-3 sm:p-5 md:p-6 shadow-xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-3 sm:pb-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-chart-8/10 text-chart-8-text border border-chart-8/20">
            <FontAwesomeIcon icon={faHeartPulse} className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base md:text-lg font-bold text-foreground tracking-tight">
                Market Health &amp; Breadth
              </h2>
              {stats && (
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${regimeBadgeColor}`}
                >
                  {stats.regime}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 1Y Period Indicator */}
        <span className="text-[11px] font-mono text-muted-foreground px-2.5 py-1 rounded-lg bg-muted/60 border border-border-subtle self-start sm:self-auto">
          1Y History
        </span>
      </div>

      {/* Metric Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 md:gap-4">
        {/* Above 200 DMA */}
        <div className="bg-muted/40 border border-border-subtle rounded-xl p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="text-[11px] text-muted-foreground font-medium">Above 200 DMA</span>
          <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
            <span className="text-lg sm:text-2xl font-bold font-mono" style={{ color: '#ff9800' }}>
              {stats ? `${stats.pctAbove200Dma}%` : '—'}
            </span>
            <span className="text-[10px] text-dim font-mono">Long-term</span>
          </div>
          <span className="text-[10px] text-dim mt-1">Regime: {stats?.pctAbove200Dma && stats.pctAbove200Dma >= 50 ? 'Bull' : 'Bear'} filter</span>
        </div>

        {/* Above 100 DMA */}
        <div className="bg-muted/40 border border-border-subtle rounded-xl p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="text-[11px] text-muted-foreground font-medium">Above 100 DMA</span>
          <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
            <span className="text-lg sm:text-2xl font-bold font-mono" style={{ color: '#0497a7' }}>
              {stats ? `${stats.pctAbove100Dma}%` : '—'}
            </span>
            <span className="text-[10px] text-dim font-mono">Intermediate</span>
          </div>
          <span className="text-[10px] text-dim mt-1">Medium-term trend</span>
        </div>

        {/* Above 50 DMA */}
        <div className="bg-muted/40 border border-border-subtle rounded-xl p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="text-[11px] text-muted-foreground font-medium">Above 50 DMA</span>
          <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
            <span className="text-lg sm:text-2xl font-bold font-mono" style={{ color: '#4caf50' }}>
              {stats ? `${stats.pctAbove50Dma}%` : '—'}
            </span>
            <span className="text-[10px] text-dim font-mono">Swing trend</span>
          </div>
          <span className="text-[10px] text-dim mt-1">Swing trend participation</span>
        </div>

        {/* Above 20 DMA */}
        <div className="bg-muted/40 border border-border-subtle rounded-xl p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="text-[11px] text-muted-foreground font-medium">Above 20 DMA</span>
          <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
            <span className="text-lg sm:text-2xl font-bold font-mono" style={{ color: '#f23645' }}>
              {stats ? `${stats.pctAbove20Dma}%` : '—'}
            </span>
            <span className="text-[10px] text-dim font-mono">Short-term</span>
          </div>
          <span className="text-[10px] text-dim mt-1">Momentum thrust</span>
        </div>
      </div>

      {/* Chart: Moving Average Breadth Over Time */}
      <div className="bg-muted/30 border border-border-subtle rounded-xl p-2.5 sm:p-4 md:p-5">
        <div className="flex items-center justify-between mb-2 sm:mb-3">
          <div className="flex items-center gap-2">
            <FontAwesomeIcon icon={faShieldHalved} className="w-3.5 h-3.5 text-chart-8-text" />
            <h3 className="text-sm md:text-base font-semibold text-foreground">
              Moving Average Breadth (% of Stocks Above DMA)
            </h3>
          </div>
          <span className="text-[10px] text-dim font-mono hidden sm:inline">50% line = Bull/Bear pivot</span>
        </div>

        <div className="h-[260px] sm:h-[340px] md:h-[460px] w-full mt-2">
          {loading && !data ? (
            <div className="h-full bg-muted/50 rounded-lg animate-pulse" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.history || []} margin={{ top: 10, right: 2, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={{ stroke: 'var(--glass-edge)' }}
                  tick={{ fill: 'var(--axis)', fontSize: 11 }}
                  minTickGap={35}
                  tickFormatter={formatXAxisDate}
                />
                <YAxis width="auto"
                  domain={[0, 100]}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--axis-secondary)', fontSize: 11 }}
                  unit="%"
                />
                <ReferenceLine y={50} stroke="color-mix(in srgb, var(--highlight) 20%, transparent)" strokeDasharray="4 4" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--tooltip)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  labelStyle={{ color: 'var(--axis)', fontWeight: 600 }}
                  labelFormatter={formatTooltipDate}
                  formatter={(val: unknown, name?: unknown) => [`${val ?? 0}%`, String(name ?? '')]}
                />
                {DMA_SERIES.map(({ key, label, color }) => (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    name={label}
                    stroke={color}
                    strokeWidth={hoveredLine === key ? 3.5 : 2}
                    strokeOpacity={hoveredLine && hoveredLine !== key ? 0.08 : 1}
                    dot={false}
                    hide={!visible[key]}
                    connectNulls={true}
                    activeDot={{ r: 5, fill: color, strokeWidth: 1.5, stroke: 'var(--highlight)' }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Custom Legend Pills with hover interaction & visibility toggle */}
        <div className="flex flex-wrap justify-center gap-2 sm:gap-3 mt-3 sm:mt-4">
          {DMA_SERIES.map(({ key, label, color }) => {
            const isHidden = !visible[key];
            const isHovered = hoveredLine === key;
            const isDimmed = hoveredLine !== null && !isHovered;

            return (
              <button
                key={key}
                type="button"
                onClick={() => setVisibilityStorage((prev) => ({ ...prev, [key]: !prev[key] }))}
                onMouseEnter={() => setHoveredLine(key)}
                onMouseLeave={() => setHoveredLine(null)}
                className={`
                  inline-flex items-center gap-2 px-3 py-1 sm:py-1.5 rounded-full border transition-all duration-200 cursor-pointer text-[11px] sm:text-xs font-medium select-none
                  ${
                    isHidden
                      ? 'opacity-40 grayscale bg-muted/30 border-border-subtle line-through text-dim'
                      : isHovered
                      ? 'scale-105 opacity-100 shadow-md bg-muted/90'
                      : isDimmed
                      ? 'opacity-30 blur-[0.4px] bg-muted/40 border-border-subtle text-muted-foreground'
                      : 'opacity-85 hover:opacity-100 bg-muted/60 hover:bg-muted/90 border-border text-subtle'
                  }
                `}
                style={{
                  borderColor: isHovered ? color : undefined,
                  boxShadow: isHovered ? `0 0 12px ${color}33` : undefined,
                }}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm transition-transform duration-200"
                  style={{
                    backgroundColor: color,
                    boxShadow: isHovered ? `0 0 8px ${color}` : undefined,
                    transform: isHovered ? 'scale(1.2)' : 'scale(1)',
                  }}
                />
                <span className="tracking-wide">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
