'use client';

import { colors as palette } from '@/lib/designTokens';
import { useMemo, memo } from 'react';
import { useRouter } from 'next/navigation';
import { ResponsiveTreeMap } from '@nivo/treemap';
import { formatNumber } from '@/lib/format';
import { motion } from 'framer-motion';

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
  if (percent === undefined) return 'transparent';
  if (percent >= 10) return '#059669'; // Emerald 600
  if (percent >= 5) return palette['accent-emerald'];  // Emerald 500
  if (percent >= 3) return palette['gain'];  // Emerald 400
  if (percent >= 1.5) return '#6ee7b7'; // Emerald 300
  if (percent > 0) return '#d1fae5';   // Emerald 100
  if (percent === 0) return palette['axis-secondary']; // Slate 500
  if (percent > -1.5) return '#fee2e2'; // Red 100
  if (percent > -3) return '#fca5a5';   // Red 300
  if (percent > -5) return palette['loss'];   // Red 400
  if (percent > -10) return palette['accent-red'];  // Red 500
  return '#b91c1c';                     // Red 700
}

export function getHeatmapTextColor(percent: number | undefined): string {
  if (percent === undefined) return 'var(--highlight)';
  if (percent > 0 && percent < 5) return 'var(--card-alt)';
  if (percent < 0 && percent > -5) return 'var(--card-alt)';
  return 'var(--highlight)';
}

export function getCapColor(cap: string | undefined): string {
  const c = (cap || '').toLowerCase();
  if (c.includes('large')) return 'bg-info/20 text-info-text border border-info/30';
  if (c.includes('mid')) return 'bg-brand-highlight/20 text-brand-highlight-text border border-brand-highlight/30';
  if (c.includes('small')) return 'bg-chart-9/20 text-chart-9-text border border-chart-9/30';
  if (c.includes('micro')) return 'bg-chart-10/20 text-chart-10-text border border-chart-10/30';
  if (c.includes('nano')) return 'bg-nano/20 text-nano border border-nano/30';
  return 'bg-accent/50 text-muted-foreground border border-border-subtle';
}

export default memo(function PortfolioHeatmap({ data, isMobile, downloading }: PortfolioHeatmapProps) {
  const router = useRouter();

  const allHoldings = useMemo(() => data?.allHoldings || [], [data?.allHoldings]);

  const treeData = useMemo(() => ({
    name: 'Portfolio',
    color: 'transparent',
    children: allHoldings.map(h => ({
      ...h,
      name: h.symbol,
      value: Math.max(h.currentValue, 1),
    })),
  }), [allHoldings]);

  if (allHoldings.length === 0) return null;

  const containerHeight = isMobile ? 400 : 480;

  return (
    <div
      className="bg-card-alt/50 rounded-2xl border border-border-subtle p-1 flex flex-col transition-all duration-200"
      style={{ height: `var(--slot-height, ${containerHeight}px)` }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 px-3.5 pt-2.5 pb-2 shrink-0">
        <h3 className="live-section-title">
          Portfolio Heatmap
        </h3>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 w-full min-h-0 relative" style={{ color: 'var(--overlay)' }}>
          <ResponsiveTreeMap
            data={treeData}
            identity="name"
            tile="binary"
            enableParentLabel={false}
            value="value"
            valueFormat={val => formatNumber(val, 0, 0)}
            margin={isMobile ? { top: 0, right: 4, bottom: 4, left: 4 } : { top: 0, right: 8, bottom: 8, left: 8 }}
            labelSkipSize={isMobile ? 18 : 28}
            innerPadding={isMobile ? 2 : 3}
            outerPadding={isMobile ? 2 : 3}
            colors={node => getHeatmapColor((node.data as { dayChangePercent?: number }).dayChangePercent)}
            nodeOpacity={1}
            nodeComponent={({ node }) => {
              const d = node.data as unknown as PortfolioHoldingItem;
              const percent = d.dayChangePercent;
              if (percent === undefined) return null;

              const textColor = getHeatmapTextColor(percent);
              const pad = isMobile ? 2 : 3;
              const availW = Math.max(0, node.width - pad * 2 - 2);
              const availH = Math.max(0, node.height - pad * 2 - 2);

              const change = `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`;
              const minFs = isMobile ? 7 : 9;
              const showPercent = availH >= minFs * 2.6 && availW >= change.length * minFs * 0.62;
              const lineHeight = Math.min(isMobile ? 13.5 : 18, availH / (showPercent ? 2 : 1));
              const maxChars = Math.floor(availW / (minFs * 0.72));
              const displaySymbol = maxChars < 2 || lineHeight < minFs ? ''
                : node.id.length <= maxChars ? node.id : node.id.slice(0, maxChars - 1) + '…';
              const fs = Math.min(lineHeight * 0.8, availW / Math.max(1, displaySymbol.length * 0.72));
              const percentFs = Math.min(lineHeight * 0.72, availW / (change.length * 0.64));
              const cx = node.width / 2;
              const symbolY = (node.height - (showPercent ? lineHeight : 0)) / 2;
              const percentY = symbolY + lineHeight;
              const clipId = `hm-${node.id.replace(/[^a-z0-9]/gi, '_')}`;

              return (
                <motion.g
                  key={node.id}
                  initial={downloading ? false : { opacity: 0, scale: 0.9, x: node.x, y: node.y }}
                  animate={{ opacity: 1, scale: 1, x: node.x, y: node.y }}
                  transition={downloading ? { duration: 0 } : {
                    type: "spring",
                    damping: 20,
                    stiffness: 300,
                    delay: (node.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % 20) / 100
                  }}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    router.push(`/stock/${encodeURIComponent(node.id)}`);
                  }}
                >
                  <defs>
                    <clipPath id={clipId}>
                      <rect
                        x={pad}
                        y={pad}
                        width={Math.max(0, node.width - pad * 2)}
                        height={Math.max(0, node.height - pad * 2)}
                        rx={2}
                        ry={2}
                      />
                    </clipPath>
                  </defs>
                  <rect
                    width={node.width}
                    height={node.height}
                    fill={node.color}
                    stroke="var(--card-alt)"
                    strokeWidth={isMobile ? 1.5 : 2}
                    rx={3}
                    ry={3}
                  />
                  {displaySymbol && (
                    <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }}>
                      <text
                        x={cx}
                        y={symbolY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={fs}
                        fontWeight="700"
                        fill={textColor}
                        style={{ filter: textColor === 'var(--highlight)' ? 'drop-shadow(0px 1px 2px color-mix(in srgb, var(--overlay) 60%, transparent))' : 'none' }}
                      >
                        {displaySymbol}
                      </text>
                      {showPercent && (
                        <text
                          x={cx}
                          y={percentY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={percentFs}
                          fontWeight="600"
                          fill={textColor}
                          fillOpacity={textColor === 'var(--highlight)' ? 0.9 : 0.8}
                          style={{ filter: textColor === 'var(--highlight)' ? 'drop-shadow(0px 1px 2px color-mix(in srgb, var(--overlay) 60%, transparent))' : 'none' }}
                        >
                          {change}
                        </text>
                      )}
                    </g>
                  )}
                </motion.g>
              );
            }}
            enableLabel={false}
            tooltip={() => null}
          />
        </div>
    </div>
  );
});
