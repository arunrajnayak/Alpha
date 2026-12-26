'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { formatNumber } from '@/lib/format';
import { rankBand } from '@/lib/screener/rank-band';
import type { PeerStockRow, StockDetailsBundle } from '@/app/actions/stock-details';

interface PeersAndBenchmarkSectionProps {
  data: StockDetailsBundle;
}

type SortKey = 'rank' | 'marketCapCr' | 'athProximity';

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
    <div className="glass-card panel-body flex flex-col gap-3 h-full">
      <h2 className="panel-title">
        Sector Peers{data.sector ? ` · ${data.sector}` : ''}
      </h2>

      {sortedPeers.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">
          No sector peers mapped for {data.symbol}.
        </div>
      ) : (
        <div className="overflow-auto max-h-[290px]">
          <table className="w-full text-xs tabular-nums">
            <thead className="sticky top-0 bg-card/95 backdrop-blur-sm z-10">
              <tr className="border-b border-border text-[10px] uppercase tracking-wider text-dim">
                <th className="text-left py-2 pr-3 font-semibold">Stock</th>
                {([
                  ['rank', 'Rank'],
                  ['marketCapCr', 'MCap (Cr)'],
                  ['athProximity', 'DD (%)'],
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
                    <td
                      className={`py-2.5 px-2.5 text-right font-semibold ${
                        peer.athProximity === null
                          ? 'text-dim'
                          : peer.athProximity >= 0.999
                          ? 'text-gain'
                          : 'text-loss'
                      }`}
                    >
                      {peer.athProximity !== null
                        ? `${((peer.athProximity - 1) * 100).toFixed(1)}%`
                        : '—'}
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
