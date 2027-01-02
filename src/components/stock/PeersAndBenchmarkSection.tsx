'use client';

import { useNearViewport } from './useNearViewport';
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

const MAX_PE_FETCH = 40;

export default function PeersAndBenchmarkSection({ data }: PeersAndBenchmarkSectionProps) {
  const router = useRouter();
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortAsc, setSortAsc] = useState(true);
  const [peMap, setPeMap] = useState<Record<string, number | null>>({});
  const [peLoading, setPeLoading] = useState(true);

  // Build list of peer symbols eligible for lazy P/E fetch (prioritize current + ranked/top-mcap order)
  const peTargets = useMemo(() => {
    const withIsin = data.peers.filter(p => Boolean(p.isin));
    if (withIsin.length <= MAX_PE_FETCH) return withIsin;
    const top = withIsin.slice(0, MAX_PE_FETCH);
    if (!top.some(p => p.isCurrent)) {
      const current = withIsin.find(p => p.isCurrent);
      if (current) top[top.length - 1] = current;
    }
    return top;
  }, [data.peers]);

  const peTargetSet = useMemo(() => new Set(peTargets.map(p => p.symbol)), [peTargets]);

  // Lazily fetch cached P/E ratios for top peers
  const { ref, ready } = useNearViewport();
  useEffect(() => {
    if (!ready) return;
    if (peTargets.length === 0) return;
    let cancelled = false;
    getPeerPeRatiosAction(peTargets.map(p => ({ symbol: p.symbol, isin: p.isin })))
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
  }, [ready, data.symbol, peTargets]);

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

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(prev => !prev);
    else {
      setSortKey(key);
      setSortAsc(key === 'rank' || key === 'pe');
    }
  };

  const isScrollable = sortedPeers.length > 10;

  return (
    <div ref={ref} className="glass-card panel-body space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="panel-title">
          Sector Peers{data.sector ? ` · ${data.sector}` : ''}
        </h2>
        {sortedPeers.length > 0 && (
          <span className="text-[11px] font-medium text-dim tabular-nums shrink-0">
            {sortedPeers.length} stocks
          </span>
        )}
      </div>

      {sortedPeers.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">
          No sector peers mapped for {data.symbol}.
        </div>
      ) : (
        <div className={`overflow-x-auto scroll-fade-x scroll-fade-[12px] max-sm:scroll-fade-s-[0px] ${isScrollable ? 'max-h-[480px] overflow-y-auto scroll-fade-b scroll-fade-[16px] pr-1' : ''}`}>
          <table className="w-full text-xs tabular-nums border-collapse">
            <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur-sm">
              <tr className="border-b border-border text-[10px] uppercase tracking-wider text-dim">
                <th className="text-left py-2 pr-3 font-semibold max-sm:sticky max-sm:left-0 max-sm:bg-card">Stock</th>
                {([
                  ['rank', 'Rank'],
                  ['marketCapCr', 'MCap (Cr)'],
                  ['pe', 'P/E'],
                  ['athProximity', 'DD (%)'],
                ] as Array<[SortKey, string]>).map(([k, label]) => (
                  <th
                    key={k}
                    onClick={() => handleSort(k)}
                    className="text-right max-md:h-11 py-2 px-2 md:px-3 font-semibold whitespace-nowrap cursor-pointer hover:text-foreground transition-colors"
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
                const pe = peMap[peer.symbol] ?? null;
                const isFetchingPe = peLoading && peTargetSet.has(peer.symbol);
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
                    <td className="py-1.5 md:py-2.5 pr-2 md:pr-3 sm:whitespace-nowrap max-sm:sticky max-sm:left-0 max-sm:bg-card max-sm:max-w-32">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-bold text-foreground wrap-anywhere">{peer.symbol}</span>
                        {peer.isCurrent && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary/20 text-primary-text">
                            Current
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-dim truncate max-w-24 sm:max-w-[220px]">{peer.companyName}</div>
                    </td>
                    <td className="py-1.5 md:py-2.5 px-2 md:px-3 text-right">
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
                    <td className="py-1.5 md:py-2.5 px-2 md:px-3 text-right text-subtle">
                      {peer.marketCapCr ? `₹${formatNumber(peer.marketCapCr, 0, 0)}` : '—'}
                    </td>
                    <td className="py-1.5 md:py-2.5 px-2 md:px-3 text-right text-subtle">
                      {pe !== null ? (
                        pe.toFixed(1)
                      ) : isFetchingPe ? (
                        <span className="inline-block w-8 h-3 rounded bg-highlight/10 animate-pulse align-middle" />
                      ) : (
                        <span className="text-dim">—</span>
                      )}
                    </td>
                    <td
                      className={`py-1.5 md:py-2.5 px-2 md:px-3 text-right font-semibold ${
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
