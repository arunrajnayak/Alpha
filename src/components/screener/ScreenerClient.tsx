'use client';

import { rankBand, WARNING_MAX_RANK } from '@/lib/screener/rank-band';

import { useState, useCallback, useEffect, useRef, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import Link from 'next/link';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import LogoutIcon from '@mui/icons-material/Logout';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import StatsBar from './StatsBar';
import RulesInfoModal from './RulesInfoModal';
import RankHistoryModal from './RankHistoryModal';
import StockChartModal from '@/components/chart/StockChartModal';
import { getScreenerData, syncScreener, getRankHistoriesBatch, type ScreenerRow, type ScreenerStats } from '@/app/actions/screener';

interface ScreenerClientProps {
  initialData: { rows: ScreenerRow[]; stats: ScreenerStats };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatMcap(cr: number): string {
  if (!cr || cr <= 0) return '—';
  return Math.round(cr).toLocaleString('en-IN');
}

const MCAP_BADGE: Record<string, { label: string; cls: string }> = {
  'Large Cap': { label: 'Large', cls: 'text-cyan-400' },
  'Large':     { label: 'Large', cls: 'text-cyan-400' },
  'large':     { label: 'Large', cls: 'text-cyan-400' },
  'Mid Cap':   { label: 'Mid',   cls: 'text-violet-400' },
  'Mid':       { label: 'Mid',   cls: 'text-violet-400' },
  'mid':       { label: 'Mid',   cls: 'text-violet-400' },
  'Small Cap': { label: 'Small', cls: 'text-fuchsia-400' },
  'Small':     { label: 'Small', cls: 'text-fuchsia-400' },
  'small':     { label: 'Small', cls: 'text-fuchsia-400' },
  'Micro Cap': { label: 'Micro', cls: 'text-lime-400' },
  'Micro':     { label: 'Micro', cls: 'text-lime-400' },
  'micro':     { label: 'Micro', cls: 'text-lime-400' },
  'Nano Cap':  { label: 'Nano',  cls: 'text-[#ff785b]' },
  'Nano':      { label: 'Nano',  cls: 'text-[#ff785b]' },
  'nano':      { label: 'Nano',  cls: 'text-[#ff785b]' },
};

function getRankAccent(rank: number): string {
  return { hold: 'rgb(34,197,94)', warning: '#fbbf24', exit: 'rgba(239,68,68,0.6)' }[rankBand(rank)];
}

function getRankTextColor(rank: number): string {
  return { hold: 'text-green-400', warning: 'text-amber-400', exit: 'text-red-400' }[rankBand(rank)];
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
    const below = r.top < 200 && window.innerHeight - r.bottom > r.top;
    setPos({
      top: below ? r.bottom + 8 : r.top - 8,
      left: Math.max(8, Math.min(r.left, window.innerWidth - 308)),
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
          className="fixed z-[9999] pointer-events-none"
          style={{ top: pos.top, left: pos.left, transform: pos.below ? undefined : 'translateY(-100%)' }}
        >
          <div
            className="rounded-xl border border-zinc-700/60 bg-zinc-950/95 backdrop-blur-md shadow-2xl overflow-hidden"
            style={{ minWidth: '200px', maxWidth: 'min(300px, calc(100vw - 16px))', boxShadow: '0 8px 32px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.04)' }}
          >
            {/* Header */}
            <div className="px-3 py-2 border-b border-zinc-800/80 flex items-center gap-1.5">
              {icon && <span className="text-zinc-400 flex items-center">{icon}</span>}
              <span className="text-[10px] font-black tracking-widest uppercase" style={{ color: 'inherit' }}>
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider ${badgeCls.includes('bg-') ? badgeCls : `border ${badgeCls} bg-zinc-800/60`}`}>{label}</span>
              </span>
            </div>
            {/* Lines */}
            <div className="px-3 py-2.5 flex flex-col gap-2">
              {lines.map((line, i) => {
                const isLock = line.startsWith('🔒') || line.includes('Min hold');
                const cleanLine = line.replace(/^[⚠🔒]\s*/, '');
                return (
                  <div key={i} className="flex items-start gap-2">
                    <span className={`mt-[5px] shrink-0 w-1.5 h-1.5 rounded-full ${
                      isLock ? 'bg-amber-400' : 'bg-zinc-500'
                    }`} />
                    <span className={`text-[11px] leading-4 ${
                      isLock ? 'text-amber-300' : 'text-zinc-300'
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
        <button
          type="button"
          className={`p-0.5 flex items-center justify-center cursor-pointer transition-colors ${badgeCls}`}
          title={label}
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
  const range = max - min || 1;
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
  const w = 200, h = 40;
  const path = buildSparklinePath(data, w, h);
  if (!path) return <span className="text-zinc-600 text-xs">—</span>;
  const isUp = data[data.length - 1] >= data[0];
  return (
    <div className="w-full h-10 flex items-center">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-full overflow-hidden block"
        preserveAspectRatio="none"
      >
        <path
          d={path}
          fill="none"
          stroke={isUp ? '#10b981' : '#f43f5e'}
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
          className={`w-3.5 h-3.5 rounded-sm ${vals[i] ? 'bg-emerald-500' : 'bg-rose-500/70'}`}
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
          className={`w-3.5 h-3.5 rounded-sm ${awayPct <= t ? 'bg-emerald-500' : 'bg-rose-500/70'}`}
        />
      ))}
    </div>
  );
});

// ─── Table skeleton row ──────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="border-b border-zinc-800/30 animate-pulse">
      <td className="pl-3 md:pl-5 pr-1 md:pr-2 py-3">
        <div className="h-7 w-7 bg-zinc-800 rounded" />
      </td>
      <td className="px-1 py-3"><div className="h-3 w-5 bg-zinc-800 rounded mx-auto" /></td>
      <td className="px-3 py-3">
        <div className="flex flex-col gap-1.5">
          <div className="h-4 w-24 bg-zinc-800 rounded" />
          <div className="h-3 w-36 bg-zinc-800/50 rounded" />
        </div>
      </td>
      <td className="px-1 py-3"><div className="h-3.5 w-10 bg-zinc-800 rounded mx-auto" /></td>
      <td className="px-2 py-3 hidden md:table-cell overflow-hidden"><div className="h-10 w-full bg-zinc-800/50 rounded" /></td>
      <td className="px-1 py-3"><div className="h-3.5 w-8 bg-zinc-800 rounded mx-auto" /></td>
      <td className="px-1 py-3"><div className="h-3.5 w-14 bg-zinc-800 rounded mx-auto" /></td>
      <td className="px-1 py-3"><div className="h-3.5 w-8 bg-zinc-800 rounded mx-auto" /></td>
      <td className="px-2 py-3">
        <div className="flex gap-0.5 justify-center">
          {[...Array(5)].map((_, i) => <div key={i} className="w-3.5 h-3.5 bg-zinc-800 rounded-sm" />)}
        </div>
      </td>
      <td className="px-2 py-3">
        <div className="flex gap-0.5 justify-center">
          {[...Array(5)].map((_, i) => <div key={i} className="w-3.5 h-3.5 bg-zinc-800 rounded-sm" />)}
        </div>
      </td>
      <td className="px-1 py-3"><div className="h-3.5 w-12 bg-zinc-800 rounded mx-auto" /></td>
    </tr>
  );
}

// ─── Table header cell ────────────────────────────────────────────────────────

const TH_BASE = 'px-1 md:px-3 py-3 md:py-4 text-[11px] md:text-sm font-bold text-zinc-300 uppercase tracking-wider select-none';

function SortHeader({
  field, current, dir, onClick, children, center, pl, title,
}: {
  field: string; current: string; dir: 'asc' | 'desc';
  onClick: (f: string) => void; children: React.ReactNode; center?: boolean; pl?: string; title?: string;
}) {
  return (
    <th
      className={`${TH_BASE} cursor-pointer hover:text-zinc-200 transition-colors${pl ? ` ${pl}` : ''}`}
      onClick={() => onClick(field)}
      title={title}
    >
      <span className={`flex items-center gap-0.5 ${center ? 'justify-center' : ''}`}>
        {children}
        {current === field && <span className="text-emerald-400 ml-0.5">{dir === 'asc' ? '↑' : '↓'}</span>}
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
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<string>('');
  const [chartSymbol, setChartSymbol] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rankHistoryCacheRef = useRef<Record<string, { date: string; rank: number; compositeScore: number }[]>>({});

  const chartRow = useMemo(() => {
    return chartSymbol ? rows.find(r => r.symbol === chartSymbol) : null;
  }, [chartSymbol, rows]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch('/api/screener/progress');
        if (res.ok) {
          const json = await res.json();
          if (json.step)     setSyncStep(json.step);
          if (json.progress != null) setSyncProgress(json.progress);
        }
      } catch {
        // ignore transient errors during polling
      }
    }, 2000);
  }, [stopPolling]);

  // Clean up polling on unmount
  useEffect(() => () => stopPolling(), [stopPolling]);

  const prefetchRankHistories = useCallback(async (tabRows: ScreenerRow[], rType: 'filtered' | 'all') => {
    // Silently pre-load all visible symbols in one DB round-trip
    const syms = tabRows.map(r => r.symbol);
    if (syms.length === 0) return;
    try {
      const batch = await getRankHistoriesBatch(syms, rType);
      rankHistoryCacheRef.current = { ...rankHistoryCacheRef.current, ...batch };
    } catch {
      // non-fatal — modal will fall back to per-symbol fetch
    }
  }, []);

  // Prefetch rank histories for the initial pre-filtered rows (deferred, non-blocking)
  useEffect(() => {
    const timer = setTimeout(() => {
      prefetchRankHistories(initialData.rows, 'filtered');
    }, 1500);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);  // only on mount — initialData is stable

  const handleTabChange = useCallback(async (tab: 'prefiltered' | 'portfolio') => {
    setActiveTab(tab);
    setSignalFilter(null);
    setLoading(true);
    try {
      const data = await getScreenerData(tab);
      setRows(data.rows);
      setStats(data.stats);
      prefetchRankHistories(data.rows, 'filtered');  // background prefetch — non-blocking
    } finally {
      setLoading(false);
    }
  }, [prefetchRankHistories]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    setSyncStep('Starting...');
    setSyncProgress(0);
    startPolling();
    try {
      const result = await syncScreener();
      if (result.success) {
        const data = await getScreenerData(activeTab);
        setRows(data.rows);
        setStats(data.stats);
      }
    } finally {
      stopPolling();
      setSyncing(false);
      setSyncStep(null);
      setSyncProgress(0);
    }
  }, [activeTab, startPolling, stopPolling]);

  const handleSort = (field: string) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir(field === 'score' || field === 'rankChange' || field === 'beta' || field === 'top50Days' ? 'desc' : 'asc'); }
  };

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
        const sig = r.exitSignal?.signalType;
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

  const isClickableTab = activeTab === 'prefiltered' || activeTab === 'portfolio';

  return (
    <motion.div className="flex min-w-0 flex-col gap-2 md:gap-4" initial={false} animate={{ opacity: 1 }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-base leading-tight md:text-3xl font-bold">
          <span className="gradient-text">Momentum Screener</span>
        </h1>
        <div className="flex items-center gap-1 md:gap-2">
          {/* Sync button */}
          <button
            onClick={handleSync}
            disabled={syncing}
            className="px-3 py-1.5 text-[10px] font-medium text-zinc-400 hover:text-white bg-zinc-800/50 hover:bg-zinc-700/50 border border-white/5 rounded-lg transition-all disabled:opacity-50"
          >
            {syncing ? (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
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
            className="px-2 py-1.5 text-[10px] font-medium text-zinc-400 hover:text-white bg-zinc-800/50 hover:bg-zinc-700/50 border border-white/5 rounded-lg transition-all disabled:opacity-30"
            title="Export CSV"
          >
            {/* Download icon */}
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>

          <button
            onClick={() => setRulesOpen(true)}
            className="px-2 py-1.5 text-[10px] font-medium text-zinc-400 hover:text-white bg-zinc-800/50 hover:bg-zinc-700/50 border border-white/5 rounded-lg transition-all"
            title="Strategy Rules"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </button>
        </div>
      </div>

      {/* Sync progress bar */}
      {syncing && (
        <div className="flex flex-col gap-1">
          <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 to-blue-400 transition-all duration-500"
              style={{ width: `${syncProgress}%` }}
            />
          </div>
          {syncStep && (
            <span className="text-[10px] text-zinc-400">{syncStep}</span>
          )}
        </div>
      )}

      {/* Stats Bar */}
      <StatsBar
        stats={stats}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        filteredCount={rows.length}
        hidePortfolio={hidePortfolio}
        onHidePortfolioChange={setHidePortfolio}
        signalFilter={signalFilter}
        onSignalFilterChange={setSignalFilter}
      />

      {/* Table */}
      <div
        className="overflow-auto rounded-lg border border-zinc-800/60"
        style={{ maxHeight: 'calc(100vh - 226px)' }}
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
              <col style={{ width: '4%',  minWidth: '55px' }} />
              <col style={{ width: '4%',  minWidth: '45px' }} />
              <col style={{ width: '16%', minWidth: '160px' }} />
              <col style={{ width: '6%',  minWidth: '60px' }} />
              <col style={{ width: '13%', minWidth: '130px' }} />
              <col style={{ width: '6%',  minWidth: '65px' }} />
              <col style={{ width: '8%',  minWidth: '85px' }} />
              <col style={{ width: '6%',  minWidth: '60px' }} />
              <col style={{ width: '8%',  minWidth: '85px' }} />
              <col style={{ width: '8%',  minWidth: '85px' }} />
              <col style={{ width: '6%',  minWidth: '60px' }} />
            </colgroup>

            <thead className="sticky top-0 z-10 bg-slate-900 border-b border-zinc-800/60">
              <tr>
                <SortHeader field="rank"   current={sortField} dir={sortDir} onClick={handleSort} pl="pl-3 md:pl-5">#</SortHeader>
                <SortHeader field="rankChange" current={sortField} dir={sortDir} onClick={handleSort} center>Δ</SortHeader>
                <SortHeader field="symbol" current={sortField} dir={sortDir} onClick={handleSort}>Stock</SortHeader>
                <SortHeader field="score"  current={sortField} dir={sortDir} onClick={handleSort} center>Score</SortHeader>
                <th className={`${TH_BASE} hidden md:table-cell`}>Trend</th>
                <SortHeader field="top50Days" current={sortField} dir={sortDir} onClick={handleSort} center title="Days in Top 50 over the last 50 trading days">Top 50</SortHeader>
                <SortHeader field="mcap"   current={sortField} dir={sortDir} onClick={handleSort} center>Marketcap</SortHeader>
                <SortHeader field="beta"   current={sortField} dir={sortDir} onClick={handleSort} center>Beta</SortHeader>
                <th className={`${TH_BASE} text-center`} title="10 / 20 / 50 / 100 / 200 DMA">DMA</th>
                <th className={`${TH_BASE} text-center`} title="Away from ATH: 10/15/20/25/30%">ATH</th>
                <SortHeader field="dd" current={sortField} dir={sortDir} onClick={handleSort} center>DD</SortHeader>
              </tr>
            </thead>

            <tbody className="divide-y divide-zinc-800/30">
              {loading ? (
                [...Array(12)].map((_, i) => <SkeletonRow key={i} />)
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2 text-zinc-500 text-sm">
                      <span>No rankings yet.</span>
                      <span className="text-xs text-zinc-600">Trigger a sync to run the pipeline.</span>
                    </div>
                  </td>
                </tr>
              ) : displayRows.map(row => {
                const exit = activeTab === 'portfolio' ? row.exitSignal : undefined;
                const isExitCandidate = !!exit && exit.signalType === 'red' && !exit.protected;
                const is5PctCircuit    = row.circuitBandPct !== null && row.circuitBandPct !== undefined && row.circuitBandPct < 15;
                const isWarning        = (!!exit && exit.signalType === 'yellow') || (activeTab === 'prefiltered' && (!!row.isBE || is5PctCircuit));
                const isProtected      = !!exit && exit.protected;
                const effectiveRank    = row.rank;

                const accentColor = isExitCandidate
                  ? 'rgb(239,68,68)'
                  : isWarning
                    ? 'rgb(234,179,8)'
                    : isProtected
                      ? 'rgb(234,179,8)'
                      : row.isUnranked
                        ? 'rgb(63,63,70)'
                        : getRankAccent(effectiveRank);

                const rankTextColor = isExitCandidate
                  ? 'text-red-400'
                  : isWarning
                    ? 'text-yellow-400'
                    : isProtected
                      ? 'text-amber-400'
                      : getRankTextColor(effectiveRank);

                const rowBg = isExitCandidate ? 'bg-red-500/[0.08] hover:bg-red-500/[0.13]'
                  : isWarning                 ? 'bg-amber-500/[0.06] hover:bg-amber-500/[0.11]'
                  : isProtected               ? 'bg-amber-500/[0.03] hover:bg-amber-500/[0.08]'
                  : row.isUnranked            ? 'bg-zinc-950'
                  : row.inPortfolio && activeTab !== 'portfolio' ? 'bg-indigo-950/30 hover:bg-indigo-950/40'
                  : 'bg-zinc-950 hover:bg-zinc-800/60';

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
                        setChartSymbol(row.symbol);
                      }
                    }}
                    className={`group transition-colors ${isClickableTab ? 'cursor-pointer' : ''} ${rowBg}`}
                  >
                    {/* Rank — left accent bar */}
                    <td
                      className="md:pl-5 md:pr-2 py-2 md:py-3"
                      style={{ boxShadow: `inset 5px 0 0 ${accentColor}` }}
                    >
                      <button type="button" className="md:hidden flex flex-col items-center justify-center w-full min-h-11"
                        aria-label={`Open ${row.symbol} rank trend`}
                        onClick={openRankTrend}>
                        <span className={`font-mono text-base font-bold tabular-nums ${rankTextColor}`}>{row.isUnranked ? '—' : effectiveRank}</span>
                        <svg aria-hidden="true" viewBox="0 0 20 12" className="w-4 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 10L7 4L11 8L19 1" />
                        </svg>
                      </button>
                      <span className="hidden md:inline">
                        {row.isUnranked ? (
                          <span className="text-zinc-600 text-xs">—</span>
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
                          ? <span className="text-zinc-600 text-xs">—</span>
                          : <span className={`font-mono text-xs font-semibold tabular-nums ${row.rankChange > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                              {row.rankChange > 0 ? `↑${row.rankChange}` : `↓${Math.abs(row.rankChange)}`}
                            </span>
                      )}
                    </td>

                    {/* Stock info */}
                    <td className="px-1 md:px-3 py-2 md:py-3">
                      <div className="flex items-center md:gap-1.5 min-w-0">
                        <div className="min-w-0 flex-1">
                          <span className={`block font-bold text-sm md:text-base wrap-anywhere leading-tight ${
                            isExitCandidate
                              ? 'text-red-300'
                              : isWarning
                                ? 'text-amber-300'
                                : isProtected
                                  ? 'text-amber-100/90'
                                  : 'text-white'
                          }`}>{row.symbol}</span>
                          <div className="mt-1 flex items-center gap-1">
                            {(() => {
                              const b = MCAP_BADGE[row.marketCapCategory || ''];
                              return b ? (
                                <span className={`text-[10px] font-medium leading-none shrink-0 flex items-center ${b.cls}`}>
                                  {b.label}
                                </span>
                              ) : null;
                            })()}
                            <span className="truncate text-[11px] text-zinc-400">{row.companyName}</span>
                          </div>
                        </div>
                        {/* Exit / Warning / Caution signal badges */}
                        {exit && activeTab === 'portfolio' && exit.signalType === 'red' && (() => {
                          const exitLines = [
                            exit.isUnranked
                               ? (exit.unrankedReason || 'Outside screener universe')
                               : exit.byRank ? `Rank #${row.rank}` : '',
                            ...(exit.byFilter ? ['Below 200 DMA and more than 25% below ATH'] : []),
                            exit.by50Dma && !exit.byFilter ? 'Below 50 DMA' : '',
                            exit.byDrawdown ? 'Unranked and down > 25% from peak since entry'
                              : exit.byDrawdownWarn ? 'Drawdown > 20% from peak since entry' : '',
                            exit.protected ? 'Min hold not met (< 14 days)' : '',
                          ].filter(Boolean) as string[];
                          return (
                            <BadgeTooltip
                              label={exit.protected ? 'LOCKED' : 'EXIT'}
                              badgeCls={exit.protected
                                ? 'text-amber-400 hover:text-amber-300'
                                : 'text-red-400 hover:text-red-300'}
                              lines={exitLines}
                              iconOnly
                              icon={exit.protected ? (
                                <LockOutlinedIcon sx={{ fontSize: 16 }} />
                              ) : (
                                <LogoutIcon sx={{ fontSize: 16 }} />
                              )}
                            />
                          );
                        })()}
                        {exit && activeTab === 'portfolio' && exit.signalType === 'yellow' && (() => {
                          const cautionLines = [
                            exit.byRank ? `Rank #${row.rank} (51–${WARNING_MAX_RANK})` : '',
                            exit.isUnranked ? (exit.unrankedReason || 'Unranked') : '',
                            exit.isBE ? 'BE series (Trade-to-Trade)' : '',
                            exit.is5PctCircuit ? '5% daily circuit limit' : '',
                            exit.by50Dma ? 'Below 50 DMA' : '',
                            exit.byDrawdownWarn && !exit.byDrawdown ? 'Drawdown > 20% from peak since entry' : '',
                          ].filter(Boolean) as string[];
                          return (
                            <BadgeTooltip
                              label="CAUTION"
                              badgeCls="text-amber-400 hover:text-amber-300"
                              lines={cautionLines}
                              iconOnly
                              icon={<WarningAmberIcon sx={{ fontSize: 16 }} />}
                            />
                          );
                        })()}
                        {/* Warning badge (BE / 5% Circuit) — shown outside portfolio tab for portfolio holdings */}
                        {activeTab !== 'portfolio' && (row.isBE || is5PctCircuit) && (() => {
                          const warnLines = [
                            row.isBE ? 'BE series (Trade-to-Trade)' : '',
                            is5PctCircuit ? '5% daily circuit limit' : '',
                          ].filter(Boolean) as string[];
                          return (
                            <BadgeTooltip
                              label="WARNING"
                              badgeCls="text-amber-400 hover:text-amber-300"
                              lines={warnLines}
                              iconOnly
                              icon={<WarningAmberIcon sx={{ fontSize: 16 }} />}
                            />
                          );
                        })()}
                        {/* Rank trend modal button — placed at last */}
                        <button
                          type="button"
                          onClick={openRankTrend}
                          className="hidden md:block p-0.5 transition-all duration-150 hover:scale-110 hover:brightness-125 cursor-pointer shrink-0"
                          title={`Open ${row.symbol} rank trend`}
                          aria-label={`Open ${row.symbol} rank trend`}
                        >
                          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none">
                            <defs>
                              <linearGradient id={`chart-grad-${row.symbol.replace(/[^a-zA-Z0-9]/g, '_')}`} x1="0%" y1="100%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="#10b981" />
                                <stop offset="50%" stopColor="#06b6d4" />
                                <stop offset="100%" stopColor="#818cf8" />
                              </linearGradient>
                            </defs>
                            <path
                              d="M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z"
                              fill={`url(#chart-grad-${row.symbol.replace(/[^a-zA-Z0-9]/g, '_')})`}
                            />
                          </svg>
                        </button>
                      </div>
                    </td>

                    {/* Score */}
                    <td className="px-1 py-3 text-center">
                      {row.isUnranked && row.compositeScore === 0 ? (
                        <span className="text-zinc-700 text-xs">—</span>
                      ) : (
                        <span className={`font-mono text-xs font-semibold tabular-nums ${row.isUnranked ? 'text-zinc-500' : 'text-zinc-300'}`}>
                          {row.compositeScore.toFixed(2)}
                        </span>
                      )}
                    </td>

                    {/* Price trend sparkline */}
                    <td className="px-2 py-3 hidden md:table-cell overflow-hidden">
                      <Sparkline data={row.sparklineData} />
                    </td>

                    {/* Top 50 Days in last 50 days */}
                    <td className="px-2 py-3 text-center whitespace-nowrap">
                      {row.top50Days !== undefined && row.top50Days > 0 ? (() => {
                        const d = row.top50Days;
                        const cls = d >= 40
                          ? 'text-emerald-400 font-bold'
                          : d >= 25
                            ? 'text-cyan-400 font-semibold'
                            : d >= 10
                              ? 'text-amber-300 font-medium'
                              : 'text-zinc-400 font-normal';
                        return (
                          <span
                            className={`font-mono text-xs tabular-nums ${cls}`}
                            title={`${d} of last 50 trading days in Top 50`}
                          >
                            {d}d
                          </span>
                        );
                      })() : (
                        <span className="font-mono text-xs text-zinc-600">—</span>
                      )}
                    </td>

                    {/* Mcap */}
                    <td className="px-1 py-3 text-center">
                      <span className="font-mono text-xs tabular-nums text-zinc-400">
                        {formatMcap(row.marketCapCr)}
                      </span>
                    </td>

                    {/* Beta */}
                    <td className="px-1 py-3 text-center">
                      {row.beta != null ? (() => {
                        const b = row.beta;
                        const cls = b > 1.5 ? 'text-amber-400' : b > 1.2 ? 'text-amber-300' : b < 0.8 ? 'text-cyan-400' : 'text-zinc-300';
                        return (
                          <span className={`font-mono text-xs font-semibold tabular-nums ${cls}`} title={`1-Year Beta vs NIFTY 50: ${b.toFixed(2)}`}>
                            {b.toFixed(2)}
                          </span>
                        );
                      })() : (
                        <span className="text-zinc-600 text-xs">—</span>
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
                          <span className="text-zinc-700 text-xs">—</span>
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
                        const cls = primaryDd >= -5 ? 'text-emerald-400' : primaryDd >= -15 ? 'text-yellow-400' : primaryDd >= -30 ? 'text-orange-400' : 'text-red-400';

                        return (
                          <div className="flex flex-col items-center gap-0.5">
                            <span className={`font-mono text-xs font-semibold tabular-nums ${cls}`}>
                              {primaryDd.toFixed(1)}%
                            </span>
                            {hasEntryDd && !isSame && (
                              <span className="font-mono text-[10px] text-zinc-500 tabular-nums leading-none mt-0.5" title="Drawdown from All-Time High">
                                ({athDd.toFixed(1)}%)
                              </span>
                            )}
                          </div>
                        );
                      })() : (
                        <span className="text-zinc-700 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
      </div>

      <RulesInfoModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

      {selectedSymbol && (
        <RankHistoryModal
          symbol={selectedSymbol}
          companyName={selectedCompany}
          rankType="filtered"
          onClose={() => setSelectedSymbol(null)}
          onOpenChart={(sym) => setChartSymbol(sym)}
          preloadedHistory={rankHistoryCacheRef.current[selectedSymbol]}
        />
      )}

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
    </motion.div>
  );
}
