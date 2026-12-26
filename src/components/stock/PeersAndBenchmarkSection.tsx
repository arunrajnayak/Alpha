'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { formatNumber } from '@/lib/format';
import { rankBand } from '@/lib/screener/rank-band';
import type { PeerStockRow, StockDetailsBundle } from '@/app/actions/stock-details';

interface PeersAndBenchmarkSectionProps {
  data: StockDetailsBundle;
}

type SortKey = 'rank' | 'marketCapCr' | 'avgSharpe' | 'aboveDma200Pct' | 'athProximity' | 'beta' | 'medianTurnoverCr';

function fmtShort(s: string) {
  try {
    return format(parseISO(s), 'd MMM');
  } catch {
    return s;
  }
}

export default function PeersAndBenchmarkSection({ data }: PeersAndBenchmarkSectionProps) {
  const router = useRouter();
  const [benchWindow, setBenchWindow] = useState<'3M' | '6M' | '1Y'>('1Y');
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortAsc, setSortAsc] = useState(true);

  const benchSeries = data.benchmark[benchWindow];
  const lastPoint = benchSeries.at(-1);
  const stockRet = lastPoint ? lastPoint.stock - 100 : null;
  const niftyRet = lastPoint ? lastPoint.nifty50 - 100 : null;
  const alphaSpread = stockRet !== null && niftyRet !== null ? stockRet - niftyRet : null;

  const sortedPeers = useMemo(() => {
    const copy = [...data.peers];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortAsc ? av - bv : bv - av;
    });
    return copy;
  }, [data.peers, sortKey, sortAsc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(prev => !prev);
    else {
      setSortKey(key);
      setSortAsc(key === 'rank');
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Stock vs NIFTY 50 Normalized Chart */}
      <div className="glass-card panel-body space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="panel-title">{data.symbol} vs Nifty 50</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Base-100 indexed relative performance
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {alphaSpread !== null && (
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full border tabular-nums ${
                  alphaSpread >= 0
                    ? 'bg-success/15 text-gain border-success/30'
                    : 'bg-destructive/15 text-loss border-destructive/30'
                }`}
              >
                Alpha: {alphaSpread >= 0 ? '+' : ''}{alphaSpread.toFixed(1)}% vs N50
              </span>
            )}
            <div className="flex items-center bg-raised/60 p-0.5 rounded-lg border border-border-subtle text-xs">
              {(['3M', '6M', '1Y'] as const).map(w => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setBenchWindow(w)}
                  className={`px-2.5 py-1 rounded-md font-bold transition-colors ${
                    benchWindow === w ? 'bg-primary/20 text-primary-text' : 'text-dim hover:text-foreground'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
        </div>

        {benchSeries.length < 2 ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            Insufficient aligned index history for {benchWindow} comparison.
          </div>
        ) : (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={benchSeries} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="color-mix(in srgb, var(--highlight) 5%, transparent)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtShort} tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={40} />
                <YAxis tick={{ fill: 'var(--dim)', fontSize: 10 }} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
                <ReferenceLine y={100} stroke="var(--dim)" strokeDasharray="4 4" strokeOpacity={0.4} />
                <Tooltip
                  cursor={{ stroke: 'color-mix(in srgb, var(--highlight) 18%, transparent)', strokeWidth: 1, strokeDasharray: '3 3' }}
                  labelFormatter={l => String(l)}
                  formatter={(v, name) => [`${Number(v ?? 0).toFixed(2)} (${Number(v ?? 0) - 100 >= 0 ? '+' : ''}${(Number(v ?? 0) - 100).toFixed(1)}%)`, String(name)]}
                  contentStyle={{
                    backgroundColor: 'var(--tooltip)',
                    borderColor: 'var(--border)',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="stock" name={data.symbol} stroke="var(--gain)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="nifty50" name="Nifty 50" stroke="var(--primary-text)" strokeWidth={1.75} strokeDasharray="4 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 2. Sector Peers Comparison Table */}
      <div className="glass-card panel-body space-y-3">
        <div>
          <h2 className="panel-title">
            Sector Peers{data.sector ? ` · ${data.sector}` : ''}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Click any column to sort · Click a row to open stock details
          </p>
        </div>

        {sortedPeers.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No sector peers mapped for {data.symbol}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-wider text-dim">
                  <th className="text-left py-2 pr-3 font-semibold">Stock</th>
                  {([
                    ['rank', 'Rank'],
                    ['marketCapCr', 'MCap (Cr)'],
                    ['avgSharpe', 'Avg Sharpe'],
                    ['athProximity', 'ATH %'],
                    ['aboveDma200Pct', '200 DMA'],
                    ['beta', 'Beta'],
                    ['medianTurnoverCr', 'Med TO (Cr)'],
                  ] as Array<[SortKey, string]>).map(([k, label]) => (
                    <th
                      key={k}
                      onClick={() => handleSort(k)}
                      className="text-right py-2 px-2.5 font-semibold whitespace-nowrap cursor-pointer hover:text-foreground transition-colors"
                    >
                      {label}
                      {sortKey === k ? (sortAsc ? ' ↑' : ' ↓') : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {sortedPeers.map((peer: PeerStockRow) => {
                  const band = peer.rank !== null ? rankBand(peer.rank) : null;
                  return (
                    <tr
                      key={peer.symbol}
                      onClick={() => {
                        if (!peer.isCurrent) router.push(`/stock/${encodeURIComponent(peer.symbol)}`);
                      }}
                      className={`transition-colors ${
                        peer.isCurrent
                          ? 'bg-primary/10 font-semibold'
                          : 'hover:bg-row-hover/70 cursor-pointer'
                      }`}
                    >
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">{peer.symbol}</span>
                          {peer.isCurrent && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary/20 text-primary-text">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-dim truncate max-w-[160px]">{peer.companyName}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-right">
                        {peer.rank !== null ? (
                          <span
                            className={`font-bold ${
                              band === 'hold' ? 'text-gain' : band === 'warning' ? 'text-warning-text' : 'text-negative-text'
                            }`}
                          >
                            #{peer.rank}
                          </span>
                        ) : (
                          <span className="text-dim">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-subtle">
                        {peer.marketCapCr ? `₹${formatNumber(peer.marketCapCr, 0)}` : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-semibold text-foreground">
                        {peer.avgSharpe !== null ? peer.avgSharpe.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-subtle">
                        {peer.athProximity !== null ? `${(peer.athProximity * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-semibold ${
                          peer.aboveDma200Pct === null
                            ? 'text-dim'
                            : peer.aboveDma200Pct >= 0
                            ? 'text-gain'
                            : 'text-loss'
                        }`}
                      >
                        {peer.aboveDma200Pct !== null
                          ? `${peer.aboveDma200Pct >= 0 ? '+' : ''}${peer.aboveDma200Pct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-subtle">
                        {peer.beta !== null ? peer.beta.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-subtle">
                        {peer.medianTurnoverCr !== null ? `₹${peer.medianTurnoverCr.toFixed(1)}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
