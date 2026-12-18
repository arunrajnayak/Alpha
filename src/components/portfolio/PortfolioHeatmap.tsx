'use client';

import { useState, useMemo, memo, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { computeSquarifiedTreemap } from '@/lib/squarify';

const StockChartModal = dynamic(() => import('@/components/chart/StockChartModal'), {
  ssr: false,
});

export interface PortfolioHoldingItem {
  symbol: string;
  currentValue: number;
  dayChangePercent: number;
  dayChange?: number;
  currentPrice?: number;
  marketCapCategory?: string;
  sector?: string;
  formattedValue: string;
  totalPnlPercent?: number;
}

interface PortfolioHeatmapProps {
  data: {
    allHoldings: PortfolioHoldingItem[];
  };
  isMobile: boolean;
  privacyMode: boolean;
  downloading?: boolean;
}

export function getHeatmapColor(percent: number | undefined): string {
  if (percent === undefined) return 'rgba(0,0,0,0)';
  if (percent >= 10) return '#059669'; // Emerald 600
  if (percent >= 5) return '#10b981';  // Emerald 500
  if (percent >= 3) return '#34d399';  // Emerald 400
  if (percent >= 1.5) return '#6ee7b7'; // Emerald 300
  if (percent > 0) return '#d1fae5';   // Emerald 100
  if (percent === 0) return '#64748b'; // Slate 500
  if (percent > -1.5) return '#fee2e2'; // Red 100
  if (percent > -3) return '#fca5a5';   // Red 300
  if (percent > -5) return '#f87171';   // Red 400
  if (percent > -10) return '#ef4444';  // Red 500
  return '#b91c1c';                     // Red 700
}

export function getHeatmapTextColor(percent: number | undefined): string {
  if (percent === undefined) return '#ffffff';
  if (percent > 0 && percent < 5) return '#0f172a';
  if (percent < 0 && percent > -5) return '#0f172a';
  return '#ffffff';
}

export function getCapColor(cap: string | undefined): string {
  const c = (cap || '').toLowerCase();
  if (c.includes('large')) return 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30';
  if (c.includes('mid')) return 'bg-violet-500/20 text-violet-400 border border-violet-500/30';
  if (c.includes('small')) return 'bg-fuchsia-500/20 text-fuchsia-400 border border-fuchsia-500/30';
  if (c.includes('micro')) return 'bg-lime-500/20 text-lime-400 border border-lime-500/30';
  if (c.includes('nano')) return 'bg-[#ff785b]/20 text-[#ff785b] border border-[#ff785b]/30';
  return 'bg-slate-700/50 text-gray-400 border border-white/5';
}

export default memo(function PortfolioHeatmap({ data, isMobile, privacyMode, downloading }: PortfolioHeatmapProps) {
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [hoveredTile, setHoveredTile] = useState<{
    item: PortfolioHoldingItem;
    x: number;
    y: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: isMobile ? 360 : 1200,
    height: isMobile ? 380 : 450,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize(prev =>
          Math.abs(prev.width - rect.width) > 12 || Math.abs(prev.height - rect.height) > 12
            ? { width: rect.width, height: rect.height }
            : prev
        );
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const allHoldings = useMemo(() => data?.allHoldings || [], [data?.allHoldings]);

  const totalValue = useMemo(() => {
    return allHoldings.reduce((sum, h) => sum + (h.currentValue || 0), 0);
  }, [allHoldings]);

  const selectedHolding = useMemo(() => {
    if (!selectedSymbol) return null;
    return allHoldings.find(h => h.symbol === selectedSymbol) || null;
  }, [selectedSymbol, allHoldings]);

  const aspectRatio = containerSize.height > 0 ? containerSize.width / containerSize.height : (isMobile ? 0.95 : 2.5);

  const rects = useMemo(() => {
    return computeSquarifiedTreemap(
      allHoldings.map(h => ({
        id: h.symbol,
        value: Math.max(h.currentValue, 1),
        data: h,
      })),
      aspectRatio
    );
  }, [allHoldings, aspectRatio]);

  if (allHoldings.length === 0) return null;

  const containerHeight = isMobile ? 420 : 500;

  return (
    <div
      className="bg-slate-900/80 rounded-2xl border border-white/5 p-1 flex flex-col"
      style={{ height: containerHeight }}
    >
      {/* Header */}
      <div className="px-4 pt-3 pb-2 shrink-0">
        <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider whitespace-nowrap">
          Portfolio Heatmap
        </h3>
      </div>

      {/* Pure HTML/CSS Squarified Treemap */}
      <div
        ref={containerRef}
        className={`flex-1 w-full min-h-0 relative overflow-hidden ${isMobile ? 'mx-1 mb-1' : 'mx-2 mb-2'}`}
        onMouseLeave={() => setHoveredTile(null)}
      >
        {rects.map((rect) => {
          const h = rect.data;
          const percent = h.dayChangePercent;
          const bgColor = getHeatmapColor(percent);
          const textColor = getHeatmapTextColor(percent);
          const isSelected = selectedSymbol === rect.id;

          // Approximate pixel dimensions for adaptive label sizing
          const pxW = (rect.width / 100) * containerSize.width;
          const pxH = (rect.height / 100) * containerSize.height;
          const pad = isMobile ? 2 : 3;
          const availW = Math.max(0, pxW - pad * 2 - 4);
          const availH = Math.max(0, pxH - pad * 2 - 4);

          const minPercentH = isMobile ? 24 : 28;
          const minPercentW = isMobile ? 28 : 34;
          const showPercent = availH >= minPercentH && availW >= minPercentW;
          const showSymbol = availW >= 20 && availH >= 14;

          const fontSize = Math.max(
            isMobile ? 7 : 8,
            Math.min(isMobile ? 10 : 12.5, availW / Math.max(rect.id.length * 0.62, 1), showPercent ? availH * 0.3 : availH * 0.45)
          );
          const percentSize = Math.min(fontSize * 0.85, isMobile ? 8.5 : 10);
          const isLightText = textColor === '#ffffff';

          return (
            <button
              key={rect.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedSymbol(rect.id);
              }}
              onMouseEnter={(e) => {
                if (downloading) return;
                const parentRect = containerRef.current?.getBoundingClientRect();
                if (!parentRect) return;
                setHoveredTile({
                  item: h,
                  x: e.clientX - parentRect.left,
                  y: e.clientY - parentRect.top,
                });
              }}
              onMouseMove={(e) => {
                if (downloading || !hoveredTile) return;
                const parentRect = containerRef.current?.getBoundingClientRect();
                if (!parentRect) return;
                setHoveredTile({
                  item: h,
                  x: e.clientX - parentRect.left,
                  y: e.clientY - parentRect.top,
                });
              }}
              onMouseLeave={() => setHoveredTile(null)}
              style={{
                position: 'absolute',
                left: `${rect.x}%`,
                top: `${rect.y}%`,
                width: `${rect.width}%`,
                height: `${rect.height}%`,
                padding: isMobile ? '1px' : '1.5px',
                minWidth: 0,
                minHeight: 0,
              }}
              className="group focus:outline-none cursor-pointer"
            >
              <div
                style={{
                  backgroundColor: bgColor,
                  color: textColor,
                  boxShadow: isSelected ? 'inset 0 0 0 2px #38bdf8' : undefined,
                }}
                className="w-full h-full rounded-[4px] flex flex-col items-center justify-center overflow-hidden px-1 transition-[filter] duration-150 group-hover:brightness-110"
              >
                {showSymbol && (
                  <span
                    style={{
                      fontSize: `${fontSize}px`,
                      lineHeight: 1.1,
                      textShadow: isLightText ? '0 1px 2px rgba(0,0,0,0.55)' : undefined,
                    }}
                    className="font-bold max-w-full truncate select-none pointer-events-none"
                  >
                    {rect.id}
                  </span>
                )}
                {showPercent && percent !== undefined && (
                  <span
                    style={{
                      fontSize: `${percentSize}px`,
                      lineHeight: 1.1,
                      opacity: isLightText ? 0.92 : 0.82,
                      textShadow: isLightText ? '0 1px 2px rgba(0,0,0,0.55)' : undefined,
                    }}
                    className="font-semibold tabular-nums select-none pointer-events-none mt-0.5"
                  >
                    {percent > 0 ? '+' : ''}{percent.toFixed(1)}%
                  </span>
                )}
              </div>
            </button>
          );
        })}

        {/* Hover Tooltip */}
        {hoveredTile && !downloading && (
          <div
            style={{
              left: Math.min(Math.max(hoveredTile.x + 12, 8), Math.max(8, containerSize.width - 195)),
              top: Math.min(Math.max(hoveredTile.y - 12, 8), Math.max(8, containerSize.height - 130)),
            }}
            className="absolute z-30 pointer-events-none bg-slate-900/95 border border-white/10 p-3 rounded-xl shadow-2xl min-w-[175px]"
          >
            <div className="flex items-center justify-between gap-4 mb-1.5">
              <span className="font-bold text-white text-sm tracking-wide">{hoveredTile.item.symbol}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${getCapColor(hoveredTile.item.marketCapCategory)}`}>
                {hoveredTile.item.marketCapCategory || 'Stock'}
              </span>
            </div>
            {hoveredTile.item.sector && (
              <div className="text-[10px] text-amber-400 mb-1.5">{hoveredTile.item.sector}</div>
            )}
            <div className="flex items-baseline gap-2 mt-1">
              <span className={`text-base font-bold tabular-nums ${(hoveredTile.item.dayChangePercent ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {(hoveredTile.item.dayChangePercent ?? 0) >= 0 ? '+' : ''}
                {hoveredTile.item.dayChangePercent?.toFixed(2)}%
              </span>
              {totalValue > 0 && (
                <span className="text-[11px] text-gray-400 font-mono">
                  ({(((hoveredTile.item.currentValue ?? 0) / totalValue) * 100).toFixed(1)}%)
                </span>
              )}
            </div>
            <div className="mt-2 pt-2 border-t border-white/5 flex justify-between text-[11px] text-gray-400">
              <span>Value</span>
              <span className="text-gray-200 font-mono">
                {privacyMode ? '****' : `₹${hoveredTile.item.formattedValue}`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Stock Chart Modal — mounted only when a tile is clicked */}
      {selectedSymbol && (
        <StockChartModal
          symbol={selectedSymbol}
          isOpen={true}
          onClose={() => setSelectedSymbol(null)}
          holding={selectedHolding}
          privacyMode={privacyMode}
        />
      )}
    </div>
  );
});
