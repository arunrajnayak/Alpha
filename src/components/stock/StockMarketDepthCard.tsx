'use client';

import { useState, useEffect, useCallback } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { getStockMarketDepthAction, type StockMarketDepthData } from '@/app/actions/stocks';
import { formatNumber } from '@/lib/format';

interface StockMarketDepthCardProps {
  symbol: string;
}

function fmtQty(qty: number): string {
  if (!qty || qty <= 0) return '—';
  if (qty >= 1e7) return `${(qty / 1e7).toFixed(2)}Cr`;
  if (qty >= 1e5) return `${(qty / 1e5).toFixed(2)}L`;
  if (qty >= 1e3) return `${(qty / 1e3).toFixed(1)}k`;
  return formatNumber(qty, 0);
}

export default function StockMarketDepthCard({ symbol }: StockMarketDepthCardProps) {
  const [data, setData] = useState<StockMarketDepthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getStockMarketDepthAction(symbol);
      if (res.success) setData(res.data);
      else setError(res.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load market depth');
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    load();
  }, [load]);

  const totalBuy = data?.totalBuyQuantity ?? 0;
  const totalSell = data?.totalSellQuantity ?? 0;
  const total = totalBuy + totalSell;
  const buyPct = total > 0 ? (totalBuy / total) * 100 : 50;

  const maxLevelQty = Math.max(
    1,
    ...(data?.depth.buy.map(b => b.quantity) ?? []),
    ...(data?.depth.sell.map(s => s.quantity) ?? [])
  );

  return (
    <div className="glass-card panel-body flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Market Depth</h2>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-glass-fill hover:bg-glass-hover border border-border text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          title="Refresh order book"
        >
          <FontAwesomeIcon icon={faRotateRight} className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading && !data ? (
        <div className="space-y-2 py-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-6 rounded bg-muted/50 animate-pulse" />
          ))}
        </div>
      ) : error && !data ? (
        <div className="py-6 text-center text-xs text-muted-foreground">
          {error}
        </div>
      ) : data ? (
        <>
          {/* Bid/Ask Pressure Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-gain font-semibold">
                Buy {fmtQty(totalBuy)} ({buyPct.toFixed(0)}%)
              </span>
              <span className="text-loss font-semibold">
                Sell {fmtQty(totalSell)} ({(100 - buyPct).toFixed(0)}%)
              </span>
            </div>
            <div className="h-2 rounded-full overflow-hidden flex bg-raised">
              <div className="bg-gain transition-all duration-300" style={{ width: `${buyPct}%` }} />
              <div className="bg-loss transition-all duration-300" style={{ width: `${100 - buyPct}%` }} />
            </div>
          </div>

          {/* 5-level Order Book */}
          <div className="grid grid-cols-2 gap-3 text-[11px] tabular-nums">
            {/* Bids */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-dim pb-1 border-b border-border-subtle">
                <span>Bid Price</span>
                <span>Qty</span>
              </div>
              {Array.from({ length: 5 }).map((_, idx) => {
                const row = data.depth.buy[idx];
                const barW = row ? Math.min(100, (row.quantity / maxLevelQty) * 100) : 0;
                return (
                  <div key={idx} className="relative flex justify-between items-center px-1.5 py-1 rounded overflow-hidden">
                    <div
                      className="absolute inset-y-0 right-0 bg-gain/12 rounded"
                      style={{ width: `${barW}%` }}
                    />
                    <span className="relative z-10 text-gain font-semibold">
                      {row && row.price > 0 ? `₹${formatNumber(row.price, 2)}` : '—'}
                    </span>
                    <span className="relative z-10 text-subtle">
                      {row && row.quantity > 0 ? fmtQty(row.quantity) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Asks */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-dim pb-1 border-b border-border-subtle">
                <span>Ask Price</span>
                <span>Qty</span>
              </div>
              {Array.from({ length: 5 }).map((_, idx) => {
                const row = data.depth.sell[idx];
                const barW = row ? Math.min(100, (row.quantity / maxLevelQty) * 100) : 0;
                return (
                  <div key={idx} className="relative flex justify-between items-center px-1.5 py-1 rounded overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 bg-loss/12 rounded"
                      style={{ width: `${barW}%` }}
                    />
                    <span className="relative z-10 text-loss font-semibold">
                      {row && row.price > 0 ? `₹${formatNumber(row.price, 2)}` : '—'}
                    </span>
                    <span className="relative z-10 text-subtle">
                      {row && row.quantity > 0 ? fmtQty(row.quantity) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-dim pt-2 border-t border-border-subtle tabular-nums">
            <span>VWAP: <strong className="text-subtle">₹{formatNumber(data.averagePrice, 2)}</strong></span>
            <span>Vol: <strong className="text-subtle">{fmtQty(data.volume)}</strong></span>
          </div>
        </>
      ) : null}
    </div>
  );
}
