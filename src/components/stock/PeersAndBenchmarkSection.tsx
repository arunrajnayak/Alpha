'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { formatNumber } from '@/lib/format';
import { rankBand } from '@/lib/screener/rank-band';
import type { PeerStockRow, StockDetailsBundle } from '@/app/actions/stock-details';

interface PeersAndBenchmarkSectionProps {
  data: StockDetailsBundle;
}

type SortKey = 'rank' | 'marketCapCr' | 'avgSharpe' | 'athProximity' | 'aboveDma200Pct' | 'beta' | 'medianTurnoverCr';

export default function PeersAndBenchmarkSection({ data }: PeersAndBenchmarkSectionProps) {
  const router = useRouter();
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortAsc, setSortAsc] = useState(true);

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
    <div className="glass-card panel-body space-y-3">
      <h2 className="panel-title">
        Sector Peers{data.sector ? ` · ${data.sector}` : ''}
      </h2>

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
  );
}
