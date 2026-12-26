'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { formatNumber } from '@/lib/format';
import { rankBand } from '@/lib/screener/rank-band';
import {
  getPeerPeRatiosAction,
  type PeerStockRow,
  type StockDetailsBundle,
} from '@/app/actions/stock-details';

interface PeersAndBenchmarkSectionProps {
  data: StockDetailsBundle;
}

type SortKey = 'rank' | 'marketCapCr' | 'pe' | 'athProximity';

export default function PeersAndBenchmarkSection({ data }: PeersAndBenchmarkSectionProps) {
  const router = useRouter();
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortAsc, setSortAsc] = useState(true);
  const [peMap, setPeMap] = useState<Record<string, number | null>>({});
  const [peLoading, setPeLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setShowAll(false);
  }, [data.symbol]);

  // Lazily fetch cached P/E ratios for displayed peers
  useEffect(() => {
    const withIsin = data.peers.filter(p => Boolean(p.isin));
    if (withIsin.length === 0) return;
    let cancelled = false;
    setPeLoading(true);
    getPeerPeRatiosAction(withIsin.map(p => ({ symbol: p.symbol, isin: p.isin })))
      .then(res => {
        if (!cancelled) setPeMap(res);
      })
      .catch(() => {
        if (!cancelled) setPeMap({});
      })
      .finally(() => {
        if (!cancelled) setPeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [data.symbol, data.peers]);

  const sortedPeers = useMemo(() => {
    const copy = [...data.peers];
    copy.sort((a, b) => {
      const av = sortKey === 'pe' ? (peMap[a.symbol] ?? null) : a[sortKey];
      const bv = sortKey === 'pe' ? (peMap[b.symbol] ?? null) : b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortAsc ? av - bv : bv - av;
    });
    return copy;
  }, [data.peers, sortKey, sortAsc, peMap]);

  const visiblePeers = useMemo(() => {
    if (showAll || sortedPeers.length <= 10) return sortedPeers;
    const top = sortedPeers.slice(0, 10);
    if (!top.some(p => p.isCurrent)) {
      const current = sortedPeers.find(p => p.isCurrent);
      if (current) top.push(current);
    }
    return top;
  }, [sortedPeers, showAll]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(prev => !prev);
    else {
      setSortKey(key);
      setSortAsc(key === 'rank' || key === 'pe');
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
                  ['pe', 'P/E'],
                  ['athProximity', 'DD (%)'],
                ] as Array<[SortKey, string]>).map(([k, label]) => (
                  <th
                    key={k}
                    onClick={() => handleSort(k)}
                    className="text-right py-2 px-3 font-semibold whitespace-nowrap cursor-pointer hover:text-foreground transition-colors"
                  >
                    {label}
                    {sortKey === k ? (sortAsc ? ' ↑' : ' ↓') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {visiblePeers.map((peer: PeerStockRow) => {
                const band = peer.rank !== null ? rankBand(peer.rank) : null;
                const pe = peMap[peer.symbol] ?? null;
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
                      <div className="text-[10px] text-dim truncate max-w-[220px]">{peer.companyName}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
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
                    <td className="py-2.5 px-3 text-right text-subtle">
                      {peer.marketCapCr ? `₹${formatNumber(peer.marketCapCr, 0, 0)}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-subtle">
                      {pe !== null ? (
                        pe.toFixed(1)
                      ) : peLoading && peer.isin ? (
                        <span className="inline-block w-8 h-3 rounded bg-raised/80 animate-pulse align-middle" />
                      ) : (
                        <span className="text-dim">—</span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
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
          {sortedPeers.length > 10 && (
            <div className="pt-2.5 flex justify-center border-t border-border-subtle">
              <button
                type="button"
                onClick={() => setShowAll(v => !v)}
                className="text-[11px] font-semibold text-primary-text hover:text-primary-200 transition-colors cursor-pointer"
              >
                {showAll ? 'Show top 10' : `View all (${sortedPeers.length})`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
