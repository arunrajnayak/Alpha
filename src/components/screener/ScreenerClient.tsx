'use client';

import { rankBand } from '@/lib/screener/rank-band';

import { useState, useCallback, useEffect, useRef, useMemo, memo } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import dynamic from 'next/dynamic';
import { useQueryClient } from '@tanstack/react-query';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import LogoutIcon from '@mui/icons-material/Logout';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { getCapCategory } from './marketCap';
import { signalReasons, tradingRestriction } from './signalReasons';
import StatsBar from './StatsBar';
import { getScreenerData, syncScreener, type ScreenerRow, type ScreenerStats } from '@/app/actions/screener';

const RankHistoryModal = dynamic(() => import('./RankHistoryModal'));
const RulesInfoModal = dynamic(() => import('./RulesInfoModal'));
const StockChartModal = dynamic(() => import('@/components/chart/StockChartModal'));

interface ScreenerClientProps {
  initialData: { rows: ScreenerRow[]; stats: ScreenerStats };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatMcap(cr: number): string {
  if (!cr || cr <= 0) return '—';
  return Math.round(cr).toLocaleString('en-IN');
}

function getRankAccent(rank: number): string {
  return { hold: 'var(--positive)', warning: 'var(--warning-text)', exit: 'color-mix(in srgb, var(--destructive) 60%, transparent)' }[rankBand(rank)];
}

function getRankTextColor(rank: number): string {
  return { hold: 'text-positive-text', warning: 'text-warning-text', exit: 'text-loss' }[rankBand(rank)];
}

// ─── Badge Tooltip ───────────────────────────────────────────────────────────

interface BadgeTooltipProps {
  label: string;
  badgeCls: string;
  lines: string[];
  icon?: React.ReactNode;
  iconOnly?: boolean;
}

function BadgeTooltip({ label, badgeCls, lines, icon, iconOnly }: BadgeTooltipProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; below: boolean } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);

  const reposition = useCallback(() => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const below = r.top < 160 && window.innerHeight - r.bottom > r.top;
    const width = Math.min(280, window.innerWidth - 24);
    const centered = r.left + r.width / 2 - width / 2;
    setPos({
      top: below ? r.bottom + 10 : r.top - 10,
      left: Math.max(12, Math.min(centered, window.innerWidth - width - 12)),
      below,
    });
  }, []);

  const handleEnter = useCallback(() => {
    reposition();
    setOpen(true);
  }, [reposition]);

  const handleLeave = useCallback(() => setOpen(false), []);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    window.addEventListener('scroll', handleLeave, true);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('scroll', handleLeave, true);
    };
  }, [open, handleLeave]);

  const tooltip = open && pos && lines.length > 0 && typeof document !== 'undefined'
    ? createPortal(
        <div
          role="tooltip"
          className="fixed z-[9999] pointer-events-none"
          style={{ top: pos.top, left: pos.left, transform: pos.below ? undefined : 'translateY(-100%)' }}
        >
          <div
            className="rounded-xl border border-accent/60 bg-inset/95 backdrop-blur-md shadow-2xl overflow-hidden"
            style={{ minWidth: '210px', maxWidth: 'min(280px, calc(100vw - 24px))', boxShadow: '0 8px 32px color-mix(in srgb, var(--overlay) 80%, transparent), 0 0 0 1px color-mix(in srgb, var(--highlight) 4%, transparent)' }}
          >
            {/* Header */}
            <div className="px-3 py-1.5 border-b border-muted/80 flex items-center gap-1.5">
              {icon && (
                <span className={`flex items-center ${badgeCls.includes('loss') || badgeCls.includes('destructive') ? 'text-loss' : badgeCls.includes('warning') ? 'text-warning-text' : 'text-muted-foreground'}`}>
                  {icon}
                </span>
              )}
              <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider uppercase ${badgeCls.includes('bg-') ? badgeCls : `border ${badgeCls} bg-muted/60`}`}>
                {label}
              </span>
            </div>
            {/* Lines */}
            <div className="px-3 py-2 flex flex-col gap-1.5">
              {lines.map((line, i) => {
                const isLock = line.startsWith('🔒') || line.includes('Min hold');
                const cleanLine = line.replace(/^[⚠🔒]\s*/, '');
                return (
                  <div key={i} className="flex items-start gap-2">
                    <span className={`mt-[5px] shrink-0 w-1.5 h-1.5 rounded-full ${
                      isLock ? 'bg-warning-text' : 'bg-dim'
                    }`} />
                    <span className={`text-[11px] leading-snug ${
                      isLock ? 'text-warning-light' : 'text-subtle'
                    }`}>{cleanLine}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <span
      ref={ref}
      className="relative inline-flex shrink-0"
      onPointerEnter={e => { if (e.pointerType === 'mouse') handleEnter(); }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') handleLeave(); }}
      onClick={e => { e.stopPropagation(); reposition(); setOpen(v => !v); }}
    >
      {iconOnly ? (
        // Center the 44px touch target without expanding the stock symbol line.
        <button
          type="button"
          className={`p-0.5 pointer-coarse:-my-[14px] flex items-center justify-center cursor-pointer transition-colors ${badgeCls}`}
          aria-label={label}
        >
          {icon}
        </button>
      ) : (
        <span
          className={`text-[9px] px-1.5 h-4 rounded border leading-none flex items-center gap-0.5 font-extrabold tracking-wider cursor-pointer ${badgeCls}`}
        >
          {icon}
          {label}
        </span>
      )}
      {tooltip}
    </span>
  );
}

// ─── Price Sparkline ─────────────────────────────────────────────────────────

function buildSparklinePath(data: number[], w: number, h: number): string | null {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  if (max === min) return `M 1 ${h / 2} H ${w - 1}`;
  const range = max - min;
  const padX = 1;
  const padY = 3;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * (w - padX * 2) + padX;
    const y = h - padY - ((v - min) / range) * (h - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return 'M ' + pts.join(' L ');
}

const Sparkline = memo(function Sparkline({ data }: { data: number[] }) {
  const w = 112, h = 30;
  const path = buildSparklinePath(data, w, h);
  if (!path) return <span className="text-disabled text-xs">—</span>;
  const delta = data[data.length - 1] - data[0];
  const direction = delta > 0 ? 'Up' : delta < 0 ? 'Down' : 'Unchanged';
  return (
    <div className="mx-auto max-w-28 h-[30px]">
      <svg
        role="img"
        aria-label={`Price trend: ${direction}`}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-full overflow-hidden block"
        preserveAspectRatio="none"
      >
        <path
          d={path}
          fill="none"
          stroke={delta > 0 ? 'var(--success)' : delta < 0 ? 'var(--negative)' : 'var(--muted-foreground)'}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
});

// ─── DMA Swatches (5 dots: 10/20/50/100/200) ────────────────────────────────

const DMA_PERIODS = [10, 20, 50, 100, 200] as const;

const DMASwatches = memo(function DMASwatches({ swatches }: { swatches: ScreenerRow['dmaSwatches'] }) {
  const vals = [swatches.above10, swatches.above20, swatches.above50, swatches.above100, swatches.above200];
  return (
    <div className="flex gap-0.5">
      {DMA_PERIODS.map((period, i) => (
        <div
          key={period}
          title={`${vals[i] ? 'Above' : 'Below'} ${period} DMA`}
          className={`w-3.5 h-3.5 rounded-sm ${vals[i] ? 'bg-success' : 'bg-negative/70'}`}
        />
      ))}
    </div>
  );
});

// ─── ATH Swatches (5 dots: 10/15/20/25/30%) ────────────────────────────────

const ATH_THRESHOLDS = [10, 15, 20, 25, 30];

const ATHSwatches = memo(function ATHSwatches({ athProximity }: { athProximity: number }) {
  const awayPct = (1 - athProximity) * 100;
  return (
    <div className="flex gap-0.5">
      {ATH_THRESHOLDS.map(t => (
        <div
          key={t}
          title={`${awayPct <= t ? 'Within' : 'Beyond'} ${t}% of ATH (${awayPct.toFixed(1)}% away)`}
          className={`w-3.5 h-3.5 rounded-sm ${awayPct <= t ? 'bg-success' : 'bg-negative/70'}`}
        />
      ))}
    </div>
  );
});

// ─── Table skeleton row ──────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="border-b border-muted/30 animate-pulse">
      <td className="pl-3 md:pl-5 pr-1 md:pr-2 py-3">
        <div className="h-7 w-7 bg-muted rounded" />
      </td>
      <td className="px-1 py-3"><div className="h-3 w-5 bg-muted rounded mx-auto" /></td>
      <td className="px-3 py-3">
        <div className="flex flex-col gap-1.5">
          <div className="h-4 w-24 bg-muted rounded" />
          <div className="h-3 w-36 bg-muted/50 rounded" />
        </div>
      </td>
      <td className="px-1 py-3"><div className="h-3.5 w-10 bg-muted rounded mx-auto" /></td>
      <td className="px-2 py-3 hidden md:table-cell text-center overflow-hidden"><div className="h-[30px] max-w-28 mx-auto bg-muted/50 rounded" /></td>
      <td className="px-1 py-3"><div className="h-3.5 w-8 bg-muted rounded mx-auto" /></td>
      <td className="px-1 py-3"><div className="h-3.5 w-14 bg-muted rounded mx-auto" /></td>
      <td className="px-1 py-3"><div className="h-3.5 w-8 bg-muted rounded mx-auto" /></td>
      <td className="px-2 py-3">
        <div className="flex gap-0.5 justify-center">
          {[...Array(5)].map((_, i) => <div key={i} className="w-3.5 h-3.5 bg-muted rounded-sm" />)}
        </div>
      </td>
      <td className="px-2 py-3">
        <div className="flex gap-0.5 justify-center">
          {[...Array(5)].map((_, i) => <div key={i} className="w-3.5 h-3.5 bg-muted rounded-sm" />)}
        </div>
      </td>
      <td className="px-1 py-3"><div className="h-3.5 w-12 bg-muted rounded mx-auto" /></td>
    </tr>
  );
}

// ─── Table header cell ────────────────────────────────────────────────────────

const TH_BASE = 'px-1 xl:px-3 py-3 md:py-4 text-[11px] md:text-xs xl:text-sm font-bold text-subtle uppercase tracking-wider select-none';

function SortHeader({
  field, current, dir, onClick, children, center, pl, title,
}: {
  field: string; current: string; dir: 'asc' | 'desc';
  onClick: (f: string) => void; children: React.ReactNode; center?: boolean; pl?: string; title?: string;
}) {
  return (
    <th
      className={`${TH_BASE} cursor-pointer hover:text-foreground transition-colors${pl ? ` ${pl}` : ''}`}
      onClick={() => onClick(field)}
      title={title}
    >
      <span className={`flex items-center gap-0.5 ${center ? 'justify-center' : ''}`}>
        {children}
        {current === field && <span className={`inline-block text-primary-text ml-0.5 transition-transform duration-200 ${dir === 'asc' ? '' : 'rotate-180'}`}>↑</span>}
      </span>
    </th>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ScreenerClient({ initialData }: ScreenerClientProps) {
  const [rows, setRows] = useState<ScreenerRow[]>(initialData.rows);
  const [stats, setStats] = useState<ScreenerStats>(initialData.stats);
  const [activeTab, setActiveTab] = useState<'prefiltered' | 'portfolio'>('portfolio');
  const [hidePortfolio, setHidePortfolio] = useState(true);
  const [signalFilter, setSignalFilter] = useState<'hold' | 'warning' | 'exit' | null>(null);
  const [loading, setLoading] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStep, setSyncStep] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState(0);
  const [sortField, setSortField] = useState('rank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const router = useRouter();
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<string>('');
  const [chartSymbol, setChartSymbol] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const queryClient = useQueryClient();

  const chartRow = useMemo(() => {
    return chartSymbol ? rows.find(r => r.symbol === chartSymbol) : null;
  }, [chartSymbol, rows]);

  const [failure, setFailure] = useState('');
  const failedTab = useRef<'prefiltered' | 'portfolio' | null>(null);
  const generation = useRef(0);
  const stopPolling = useCallback(() => {
    generation.current++;
    if (pollRef.current) clearTimeout(pollRef.current);
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    const id = generation.current;
    const poll = async () => {
      let delay = 2000;
      try {
        const res = await fetch('/api/screener/progress');
        if (!res.ok) throw new Error();
        const json = await res.json();
        if (generation.current !== id) return;
        if (json.step) setSyncStep(json.step);
        if (json.progress != null) setSyncProgress(json.progress);
      } catch { delay = 6000; }
      if (generation.current === id) pollRef.current = setTimeout(poll, delay);
    };
    pollRef.current = setTimeout(poll, 2000);
  }, [stopPolling]);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const handleTabChange = useCallback(async (tab: 'prefiltered' | 'portfolio', force = false) => {
    if (loading || syncing) return;
    setLoading(true);
    try {
      const data = await queryClient.fetchQuery({
        queryKey: ['portfolio', 'screener', initialData.stats.dataDate, tab],
        queryFn: () => getScreenerData(tab),
        staleTime: force ? 0 : 60000,
        retry: false,
      });
      failedTab.current = null;
      setActiveTab(tab);
      setSignalFilter(null);
      setRows(data.rows);
      setStats(data.stats);
      setFailure('');
    } catch {
      failedTab.current = tab;
      setFailure('Could not load the requested rankings. Showing the previous view.');
    } finally {
      setLoading(false);
    }
  }, [initialData.stats.dataDate, loading, syncing, queryClient]);

  const handleSync = useCallback(async () => {
    failedTab.current = null;
    setSyncing(true);
    setSyncStep('Starting...');
    setSyncProgress(0);
    startPolling();
    try {
      const result = await syncScreener();
      if (result.success) {
        void queryClient.invalidateQueries({ queryKey: ['market', 'rank-history'] });
        queryClient.removeQueries({ queryKey: ['portfolio', 'screener'] });
        const data = await getScreenerData(activeTab);
        setFailure('');
        setSignalFilter(null);
        setRows(data.rows);
        setStats(data.stats);
      } else setFailure('Sync failed. Showing previous rankings.');
    } catch {
      setFailure('Sync failed. Showing previous rankings.');
    } finally {
      stopPolling();
      setSyncing(false);
      setSyncStep(null);
      setSyncProgress(0);
    }
  }, [activeTab, startPolling, stopPolling, queryClient]);

  const handleSort = (field: string) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir(field === 'score' || field === 'rankChange' || field === 'beta' || field === 'top50Days' ? 'desc' : 'asc'); }
  };

  const displayRows = useMemo(() => {
    let filtered = [...rows];

    // On prefiltered ("All Ranked") tab, exclude BE and 5% circuit stocks unless part of portfolio
    if (activeTab === 'prefiltered') {
      filtered = filtered.filter(r => r.inPortfolio || (!r.isBE && !(r.circuitBandPct !== null && r.circuitBandPct < 15)));
    }

    if (activeTab === 'prefiltered' && hidePortfolio) {
      filtered = filtered.filter(r => !r.inPortfolio);
    }

    if (activeTab === 'portfolio' && signalFilter) {
      filtered = filtered.filter(r => {
        if (signalFilter === 'hold') {
          return !r.exitSignal;
        } else if (signalFilter === 'warning') {
          return r.exitSignal?.signalType === 'yellow';
        } else if (signalFilter === 'exit') {
          return r.exitSignal?.signalType === 'red';
        }
        return true;
      });
    }

    return filtered.sort((a, b) => {
      // Pin active exit stocks (red signal, not protected) to the end of the table on the portfolio tab
      if (activeTab === 'portfolio') {
        const aIsExit = a.exitSignal?.signalType === 'red' && !a.exitSignal?.protected;
        const bIsExit = b.exitSignal?.signalType === 'red' && !b.exitSignal?.protected;
        if (aIsExit && !bIsExit) return 1;
        if (!aIsExit && bIsExit) return -1;
      }

      // Unranked holdings have no comparable Hybrid Z-score.
      if (sortField === 'rank' || sortField === 'default' || sortField === 'score') {
        if (!!a.isUnranked !== !!b.isUnranked) return a.isUnranked ? 1 : -1;
        if (sortField !== 'score') return sortDir === 'asc' ? a.rank - b.rank : b.rank - a.rank;
      }

      let cmp = 0;
      switch (sortField) {
        case 'symbol': cmp = a.symbol.localeCompare(b.symbol); break;
        case 'mcap':   cmp = a.marketCapCr - b.marketCapCr; break;
        case 'dd': {
          if (activeTab === 'portfolio') {
            const aDd = a.drawdownSinceEntry ?? 0;
            const bDd = b.drawdownSinceEntry ?? 0;
            cmp = aDd - bDd;
          } else {
            cmp = a.athProximity - b.athProximity;
          }
          break;
        }
        case 'score':      cmp = a.compositeScore - b.compositeScore; break;
        case 'top50Days':  cmp = (a.top50Days ?? 0) - (b.top50Days ?? 0); break;
        case 'beta':       cmp = (a.beta ?? 0) - (b.beta ?? 0); break;
        case 'rankChange': cmp = (a.rankChange ?? 0) - (b.rankChange ?? 0); break;
        default: {
          cmp = a.rank - b.rank;
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, sortField, sortDir, activeTab, hidePortfolio, signalFilter]);

  const handleExportCSV = () => {
    if (!displayRows.length) return;
    const headers = ['Rank', 'Symbol', 'Company', 'Score', 'Top 50 Days (50d)', 'Beta', 'Avg Sharpe', 'ATH Proximity', 'Price', '200 DMA %', 'Turnover Cr', 'Market Cap Cr', 'Category', 'Rank Change'];
    const csvRows = displayRows.map(r => {
      const rk = r.rank;
      return [
        rk === 9999 ? '' : rk,
        r.symbol,
        r.companyName,
        r.isUnranked ? '' : r.compositeScore.toFixed(4),
        r.top50Days ?? 0,
        r.beta != null ? r.beta.toFixed(2) : '',
        r.avgSharpe.toFixed(4),
        r.athProximity.toFixed(4),
        r.currentPrice.toFixed(2),
        r.aboveDma200Pct.toFixed(2),
        r.medianTurnoverCr.toFixed(2),
        r.marketCapCr.toFixed(0),
        r.marketCapCategory || '',
        r.rankChange ?? '',
      ];
    });
    const csv = [headers.join(','), ...csvRows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `screener-${activeTab}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isClickableTab = activeTab === 'prefiltered' || activeTab === 'portfolio';

  return (
    <motion.div className="page-stack screener-page" initial={false} animate={{ opacity: 1 }}>
      {/* Header */}
      <div className="page-toolbar">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="page-title">
            <span className="gradient-text">Momentum Screener</span>
          </h1>
          {stats.lastUpdatedAt && (
            <p className="text-[11px] sm:text-xs text-muted-foreground tabular-nums">
              Updated{' '}
              {new Intl.DateTimeFormat('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true,
                timeZone: 'Asia/Kolkata',
              }).format(new Date(stats.lastUpdatedAt))}{' '}
              IST
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 md:gap-2">
          {/* Sync button */}
          <button
            onClick={handleSync}
            disabled={syncing || loading}
            className="alpha-action min-w-24 text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-accent/50 border border-border-subtle rounded-lg transition-all disabled:opacity-50"
          >
            {syncing ? (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 border-2 border-muted-foreground border-t-transparent rounded-full animate-spin" />
                Syncing...
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                Sync
              </span>
            )}
          </button>

          {/* CSV Export button */}
          <button
            onClick={handleExportCSV}
            disabled={!displayRows.length}
            className="alpha-icon inline-flex items-center justify-center text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-accent/50 border border-border-subtle rounded-lg transition-all disabled:opacity-30"
            title="Export CSV"
          >
            {/* Download icon */}
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>

          <button
            onClick={() => setRulesOpen(true)}
            className="alpha-icon inline-flex items-center justify-center text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-accent/50 border border-border-subtle rounded-lg transition-all"
            title="Strategy Rules"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </button>
        </div>
      </div>

      {/* Sync progress bar */}
      {syncing && (
        <div className="flex flex-col gap-1">
          <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary-strong to-primary-text transition-all duration-500"
              style={{ width: `${syncProgress}%` }}
            />
          </div>
          {syncStep && (
            <span className="text-[10px] text-muted-foreground">{syncStep}</span>
          )}
        </div>
      )}

      {(failure || stats.eligibilityUnknown) && <div role="status" className="text-xs text-warning-light">
        {failure} {stats.eligibilityUnknown && 'Instrument list unavailable. Eligibility is unknown and signals are paused.'}
        {stats.dataDate && ` Rankings as of ${stats.dataDate}.`}
        <button disabled={loading || syncing} className="ml-2 underline" onClick={() => handleTabChange(failedTab.current ?? activeTab, true)}>Retry</button>
      </div>}
      <StatsBar
        stats={stats}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        hidePortfolio={hidePortfolio}
        onHidePortfolioChange={setHidePortfolio}
        signalFilter={signalFilter}
        onSignalFilterChange={setSignalFilter}
      />

      {/* Table */}
      <div
        className="min-h-0 overflow-auto overscroll-contain rounded-lg border border-muted/60"
        onTouchStart={event => {
          // Only allow pull-to-refresh from the top of the table.
          if (event.currentTarget.scrollTop > 0) event.stopPropagation();
        }}
      >
        <table className="table-fixed text-sm w-[calc(100%+582px)] md:w-full md:min-w-[1000px]">
            {/* First four columns fit the scroller. The six swipeable metrics total 582px. */}
            <colgroup className="md:hidden">
              <col className="w-[46px]" />
              <col className="w-[38px]" />
              <col />
              <col className="w-[64px]" />
              {[80, 128, 70, 110, 110, 84].map((width, i) => <col key={i} style={{ width }} />)}
            </colgroup>
            <colgroup className="hidden md:table-column-group">
              <col className="w-[6%]" />
              <col className="w-[4%]" />
              <col />{/* Stock takes the space left after the compact trend column. */}
              <col className="w-[7%]" />
              <col className="w-32" />
              <col className="w-[8%]" />
              <col className="w-[10%]" />
              <col className="w-[6%]" />
              <col className="w-[9%]" />
              <col className="w-[9%]" />
              <col className="w-[7%]" />
            </colgroup>

            <thead className="sticky top-0 z-10 bg-card-alt border-b border-muted/60">
              <tr>
                <SortHeader field="rank"   current={sortField} dir={sortDir} onClick={handleSort} pl="pl-3 md:pl-5">#</SortHeader>
                <SortHeader field="rankChange" current={sortField} dir={sortDir} onClick={handleSort} center>Δ</SortHeader>
                <SortHeader field="symbol" current={sortField} dir={sortDir} onClick={handleSort}>Stock</SortHeader>
                <SortHeader field="score"  current={sortField} dir={sortDir} onClick={handleSort} center>Score</SortHeader>
                <th className={`${TH_BASE} hidden md:table-cell text-center`}>Trend</th>
                <SortHeader field="top50Days" current={sortField} dir={sortDir} onClick={handleSort} center title="Days in Top 50 over the last 50 trading days">Top 50</SortHeader>
                <SortHeader field="mcap"   current={sortField} dir={sortDir} onClick={handleSort} center title="Market capitalization in ₹ crore">MCap</SortHeader>
                <SortHeader field="beta"   current={sortField} dir={sortDir} onClick={handleSort} center>Beta</SortHeader>
                <th className={`${TH_BASE} text-center`} title="10 / 20 / 50 / 100 / 200 DMA">DMA</th>
                <th className={`${TH_BASE} text-center`} title="Away from ATH: 10/15/20/25/30%">ATH</th>
                <SortHeader field="dd" current={sortField} dir={sortDir} onClick={handleSort} center>DD</SortHeader>
              </tr>
            </thead>

            <tbody className="divide-y divide-muted/30">
              {loading ? (
                [...Array(12)].map((_, i) => <SkeletonRow key={i} />)
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2 text-dim text-sm">
                      <span>No rankings yet.</span>
                      <span className="text-xs text-disabled">Trigger a sync to run the pipeline.</span>
                    </div>
                  </td>
                </tr>
              ) : displayRows.map(row => {
                const cap = getCapCategory(row.marketCapCategory);
                const exit = activeTab === 'portfolio' ? row.exitSignal : undefined;
                const isExitCandidate = !!exit && exit.signalType === 'red' && !exit.protected;
                const is5PctCircuit    = row.circuitBandPct !== null && row.circuitBandPct !== undefined && row.circuitBandPct < 15;
                const isWarning        = (!!exit && exit.signalType === 'yellow') || (activeTab === 'prefiltered' && (!!row.isBE || is5PctCircuit));
                const isProtected      = !!exit && exit.protected;
                const effectiveRank    = row.rank;

                const accentColor = isExitCandidate
                  ? 'var(--destructive)'
                  : isWarning
                    ? 'var(--notice)'
                    : isProtected
                      ? 'var(--notice)'
                      : row.isUnranked
                        ? 'var(--line)'
                        : getRankAccent(effectiveRank);

                const rankTextColor = isExitCandidate
                  ? 'text-loss'
                  : isWarning
                    ? 'text-notice-text'
                    : isProtected
                      ? 'text-warning-text'
                      : getRankTextColor(effectiveRank);

                const rowBg = isExitCandidate ? 'bg-destructive/[0.08] hover:bg-destructive/[0.13]'
                  : isWarning                 ? 'bg-warning/[0.06] hover:bg-warning/[0.11]'
                  : isProtected               ? 'bg-warning/[0.03] hover:bg-warning/[0.08]'
                  : row.isUnranked            ? 'bg-inset'
                  : row.inPortfolio && activeTab !== 'portfolio' ? 'bg-brand-secondary-dark/30 hover:bg-brand-secondary-dark/40'
                  : 'bg-inset hover:bg-muted/60';

                const openRankTrend = (e: React.MouseEvent<HTMLButtonElement>) => {
                  e.stopPropagation();
                  setSelectedSymbol(row.symbol);
                  setSelectedCompany(row.companyName);
                };

                return (
                  <tr
                    key={row.symbol}
                    onClick={() => {
                      if (isClickableTab) {
                        router.push(`/stock/${encodeURIComponent(row.symbol)}`);
                      }
                    }}
                    className={`group transition-colors ${isClickableTab ? 'cursor-pointer' : ''} ${rowBg}`}
                  >
                    {/* Rank — left accent bar */}
                    <td
                      className="md:pl-5 md:pr-2 py-2 md:py-3"
                      style={{ boxShadow: `inset 3px 0 0 ${accentColor}` }}
                    >
                      <button type="button" className="md:hidden flex flex-col items-center justify-center w-full min-h-11"
                        aria-label={`Open ${row.symbol} rank trend`}
                        onClick={openRankTrend}>
                        <span className={`font-mono text-base font-bold tabular-nums ${rankTextColor}`}>{row.isUnranked ? '—' : effectiveRank}</span>
                        <svg aria-hidden="true" viewBox="0 0 20 12" className="w-4 text-info-text" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 10L7 4L11 8L19 1" />
                        </svg>
                      </button>
                      <span className="hidden md:inline">
                        {row.isUnranked ? (
                          <span className="text-disabled text-xs">—</span>
                        ) : (
                          <span className={`font-mono text-xl font-black tabular-nums leading-none ${rankTextColor}`}>
                            {effectiveRank}
                          </span>
                        )}
                      </span>
                    </td>

                    {/* Rank change */}
                    <td className="px-1 py-3 text-center">
                      {!row.isUnranked && (
                        row.rankChange == null || row.rankChange === 0
                          ? <span className="text-disabled text-xs">—</span>
                          : <span className={`font-mono text-xs font-semibold tabular-nums ${row.rankChange > 0 ? 'text-gain' : 'text-loss'}`}>
                              {row.rankChange > 0 ? `↑${row.rankChange}` : `↓${Math.abs(row.rankChange)}`}
                            </span>
                      )}
                    </td>

                    {/* Stock info */}
                    <td className="px-1 xl:px-3 py-2 md:py-3">
                      <div className="flex items-center gap-1.5">
                        <span title={row.symbol} className={`min-w-0 max-md:[overflow-wrap:anywhere] md:truncate font-bold text-sm xl:text-base leading-tight ${
                          isExitCandidate
                            ? 'text-destructive-light'
                            : isWarning
                              ? 'text-warning-light'
                              : isProtected
                                ? 'text-warning-100/90'
                                : 'text-foreground'
                        }`}>{row.symbol}</span>
                        {cap && (
                          <span className={`shrink-0 text-[10px] font-medium leading-none ${cap.color}`}>
                            {cap.label}
                          </span>
                        )}
                        {/* Exit / Warning / Caution signal badges */}
                        {exit?.signalType === 'red' ? (
                          <BadgeTooltip
                            label={exit.protected ? 'LOCKED' : 'EXIT'}
                            badgeCls={exit.protected
                              ? 'text-warning-text hover:text-warning-light'
                              : 'text-loss hover:text-destructive-light'}
                            lines={signalReasons(row, exit)}
                            iconOnly
                            icon={exit.protected ? (
                              <LockOutlinedIcon sx={{ fontSize: 16 }} />
                            ) : (
                              <LogoutIcon sx={{ fontSize: 16 }} />
                            )}
                          />
                        ) : isWarning && (
                          <BadgeTooltip
                            label={exit ? 'CAUTION' : 'WARNING'}
                            badgeCls="text-warning-text hover:text-warning-light"
                            lines={exit ? signalReasons(row, exit) : [tradingRestriction(!!row.isBE, row.circuitBandPct)]}
                            iconOnly
                            icon={<WarningAmberIcon sx={{ fontSize: 16 }} />}
                          />
                        )}
                        {/* Rank trend modal button — placed at last */}
                        <button
                          type="button"
                          onClick={openRankTrend}
                          className="hidden md:block px-0.5 transition-all duration-150 hover:scale-110 hover:brightness-125 cursor-pointer shrink-0"
                          title={`Open ${row.symbol} rank trend`}
                          aria-label={`Open ${row.symbol} rank trend`}
                        >
                          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none">
                            <defs>
                              <linearGradient id={`chart-grad-${row.symbol.replace(/[^a-zA-Z0-9]/g, '_')}`} x1="0%" y1="100%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="var(--success)" />
                                <stop offset="50%" stopColor="var(--info)" />
                                <stop offset="100%" stopColor="var(--brand-secondary-text)" />
                              </linearGradient>
                            </defs>
                            <path
                              d="M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z"
                              fill={`url(#chart-grad-${row.symbol.replace(/[^a-zA-Z0-9]/g, '_')})`}
                            />
                          </svg>
                        </button>
                      </div>
                      <span title={row.companyName} className="mt-1 block truncate text-[11px] text-muted-foreground">
                        {row.companyName}
                      </span>
                    </td>

                    {/* Score */}
                    <td className="px-1 py-3 text-center">
                      {row.isUnranked && row.compositeScore === 0 ? (
                        <span className="text-accent text-xs">—</span>
                      ) : (
                        <span className={`font-mono text-xs font-semibold tabular-nums ${row.isUnranked ? 'text-dim' : 'text-subtle'}`}>
                          {row.compositeScore.toFixed(2)}
                        </span>
                      )}
                    </td>

                    {/* Price trend sparkline */}
                    <td className="px-2 py-3 hidden md:table-cell text-center overflow-hidden">
                      <Sparkline data={row.sparklineData} />
                    </td>

                    {/* Top 50 Days in last 50 days */}
                    <td className="px-2 py-3 text-center whitespace-nowrap">
                      {row.top50Days !== undefined && row.top50Days > 0 ? (() => {
                        const d = row.top50Days;
                        const cls = d >= 40
                          ? 'text-gain font-bold'
                          : d >= 25
                            ? 'text-info-text font-semibold'
                            : d >= 10
                              ? 'text-warning-light font-medium'
                              : 'text-muted-foreground font-normal';
                        return (
                          <span
                            className={`font-mono text-xs tabular-nums ${cls}`}
                            title={`${d} of last 50 trading days in Top 50`}
                          >
                            {d}d
                          </span>
                        );
                      })() : (
                        <span className="font-mono text-xs text-disabled">—</span>
                      )}
                    </td>

                    {/* Mcap */}
                    <td className="px-1 py-3 text-center">
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {formatMcap(row.marketCapCr)}
                      </span>
                    </td>

                    {/* Beta */}
                    <td className="px-1 py-3 text-center">
                      {row.beta != null ? (() => {
                        const b = row.beta;
                        const cls = b > 1.5 ? 'text-warning-text' : b > 1.2 ? 'text-warning-light' : b < 0.8 ? 'text-info-text' : 'text-subtle';
                        return (
                          <span className={`font-mono text-xs font-semibold tabular-nums ${cls}`} title={`1-Year Beta vs NIFTY 50: ${b.toFixed(2)}`}>
                            {b.toFixed(2)}
                          </span>
                        );
                      })() : (
                        <span className="text-disabled text-xs">—</span>
                      )}
                    </td>

                    {/* DMA swatches (10/20/50/100/200) */}
                    <td className="px-2 py-3">
                      <div className="flex justify-center">
                        <DMASwatches swatches={row.dmaSwatches} />
                      </div>
                    </td>

                    {/* ATH swatches */}
                    <td className="px-2 py-3">
                      <div className="flex justify-center">
                        {row.currentPrice > 0 ? (
                          <ATHSwatches athProximity={row.athProximity} />
                        ) : (
                          <span className="text-accent text-xs">—</span>
                        )}
                      </div>
                    </td>

                    {/* DD — drawdown */}
                    <td className="px-1 py-3 text-center">
                      {row.currentPrice > 0 ? (() => {
                        const athDd = -((1 - row.athProximity) * 100);
                        
                        const isPortfolioTab = activeTab === 'portfolio';
                        const hasEntryDd = isPortfolioTab && row.drawdownSinceEntry !== undefined && row.drawdownSinceEntry !== null;
                        const entryDd = row.drawdownSinceEntry ?? 0;
                        const isSame = hasEntryDd && Math.abs(athDd - entryDd) < 0.05;

                        // Primary value is drawdown since entry on portfolio tab, else ATH drawdown
                        const primaryDd = hasEntryDd ? entryDd : athDd;
                        const cls = primaryDd >= -5 ? 'text-gain' : primaryDd >= -15 ? 'text-notice-text' : primaryDd >= -30 ? 'text-caution-text' : 'text-loss';

                        return (
                          <div className="flex flex-col items-center gap-0.5">
                            <span className={`font-mono text-xs font-semibold tabular-nums ${cls}`}>
                              {primaryDd.toFixed(1)}%
                            </span>
                            {hasEntryDd && !isSame && (
                              <span className="font-mono text-[10px] text-dim tabular-nums leading-none mt-0.5" title="Drawdown from All-Time High">
                                ({athDd.toFixed(1)}%)
                              </span>
                            )}
                          </div>
                        );
                      })() : (
                        <span className="text-accent text-xs">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
      </div>

      {rulesOpen && <RulesInfoModal open onClose={() => setRulesOpen(false)} />}

      {selectedSymbol && (
        <RankHistoryModal
          symbol={selectedSymbol}
          companyName={selectedCompany}
          rankType="filtered"
          onClose={() => setSelectedSymbol(null)}
          onOpenChart={(sym) => setChartSymbol(sym)}
        />
      )}

      {chartSymbol && (
        <StockChartModal
          symbol={chartSymbol}
          isOpen={!!chartSymbol}
          onClose={() => setChartSymbol(null)}
          holding={chartRow ? {
            symbol: chartRow.symbol,
            currentPrice: chartRow.currentPrice > 0 ? chartRow.currentPrice : undefined,
            marketCapCategory: chartRow.marketCapCategory || undefined,
          } : null}
        />
      )}
    </motion.div>
  );
}
