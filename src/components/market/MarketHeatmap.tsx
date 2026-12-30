'use client';

import { timings } from '@/lib/ui-motion';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { useRouter } from 'next/navigation';
import { colors as palette } from '@/lib/designTokens';
import { memo, useMemo } from 'react';
import { ResponsiveTreeMap } from '@nivo/treemap';
import { motion } from 'motion/react';

interface MarketHeatmapProps {
  constituents: Array<{
    symbol: string;
    lastPrice: number;
    changePercent: number;
    volume: number;
    weight: number;
  }>;
  isMobile: boolean;
  // Index stats — integrated into the card header
  indexName?: string;
  indexValue?: number;
  indexChangePercent?: number;
  advancing?: number;
  declining?: number;
  unchanged?: number;
  loading?: boolean;
}

export default memo(function MarketHeatmap({
  constituents,
  isMobile,
  indexName,
  indexValue,
  indexChangePercent,
  advancing,
  declining,
  unchanged,
  loading,
}: MarketHeatmapProps) {
  const router = useRouter();
  const count = constituents?.length || 0;

  // Dynamic height: scale up for indices with many constituents
  const height = useMemo(() => {
    if (isMobile) return count > 100 ? 500 : 350;
    if (count > 200) return 700;
    if (count > 100) return 600;
    return 500;
  }, [count, isMobile]);

  const treeData = useMemo(() => {
    const seen = new Set<string>();
    const uniqueConstituents = (constituents || []).filter(c => {
      if (!c.symbol || seen.has(c.symbol)) return false;
      seen.add(c.symbol);
      return true;
    });

    return {
      name: 'Market',
      color: 'transparent',
      children: uniqueConstituents.map(c => ({
        name: c.symbol,
        value: Math.max(c.weight, 0.01),
        changePercent: c.changePercent,
        lastPrice: c.lastPrice,
      })),
    };
  }, [constituents]);

  if (!constituents || constituents.length === 0) return null;

  const hasIndexStats = indexName !== undefined;
  const total = (advancing ?? 0) + (declining ?? 0) + (unchanged ?? 0);
  const advPct = total > 0 ? ((advancing ?? 0) / total) * 100 : 0;
  const decPct = total > 0 ? ((declining ?? 0) / total) * 100 : 0;
  const unchPct = total > 0 ? ((unchanged ?? 0) / total) * 100 : 0;
  const isPositive = (indexChangePercent ?? 0) >= 0;

  return (
    <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-1 flex flex-col" style={{ height }}>
      <div className="px-4 pt-4 pb-3 shrink-0">
        {hasIndexStats ? (
          /* Integrated index stats header */
          <div className="flex items-center justify-between gap-4 flex-wrap">
            {/* Left: name + value + change */}
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
                  {indexName}
                </span>
                {loading && (
                  <span className="w-2.5 h-2.5 border-2 border-primary-text border-t-transparent rounded-full animate-spin shrink-0" />
                )}
              </div>
              {(indexValue ?? 0) > 0 && (
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-lg font-bold text-foreground tabular-nums">
                    <AnimatedNumber value={indexValue ?? 0} />
                  </span>
                  <span className={`text-sm font-bold tabular-nums ${isPositive ? 'text-gain' : 'text-negative'}`}>
                    {isPositive ? '+' : ''}<AnimatedNumber value={indexChangePercent ?? 0} decimals={2} suffix="%" />
                  </span>
                </div>
              )}
            </div>
            {/* Right: Advance / Decline bar + Refresh */}
            <div className="flex items-center gap-3 shrink-0 flex-1 min-w-[200px] max-w-[380px]">
              {total > 0 && (
                <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                  <div className="flex justify-between items-end px-0.5 font-mono tracking-tight">
                    <span className="text-sm font-bold text-gain">{advancing}</span>
                    <span className="text-sm font-bold text-negative">{declining}</span>
                  </div>
                  <div className="relative h-2.5 w-full rounded-full overflow-hidden flex bg-muted shadow-inner">
                    <motion.div
                      className="h-full bg-gain"
                      initial={{ width: 0 }}
                      animate={{ width: `${advPct}%` }}
                      transition={{ duration: timings.countUp, ease: 'easeOut' }}
                    />
                    {unchPct > 0 && (
                      <motion.div
                        className="h-full bg-disabled/80"
                        initial={{ width: 0 }}
                        animate={{ width: `${unchPct}%` }}
                        transition={{ duration: timings.countUp, ease: 'easeOut', delay: 0.1 }}
                      />
                    )}
                    <motion.div
                      className="h-full bg-negative"
                      initial={{ width: 0 }}
                      animate={{ width: `${decPct}%` }}
                      transition={{ duration: timings.countUp, ease: 'easeOut', delay: 0.2 }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Fallback: plain label */
          <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Market Heatmap</h3>
        )}
      </div>
      <div className="flex-1 w-full min-h-0" style={{ color: 'var(--overlay)' }}>
        <ResponsiveTreeMap
          data={treeData}
          identity="name"
          value="value"
          margin={{ top: 0, right: 4, bottom: 4, left: 4 }}
          labelSkipSize={isMobile ? 40 : 28}
          innerPadding={count > 100 ? 1 : 2}
          outerPadding={count > 100 ? 1 : 2}
          colors={(node) => {
            const d = node.data as { changePercent?: number };
            const p = d.changePercent;
            if (p === undefined) return 'transparent';
            if (p >= 10) return '#059669';
            if (p >= 5) return palette['accent-emerald'];
            if (p >= 3) return palette['gain'];
            if (p >= 1.5) return '#6ee7b7';
            if (p > 0) return '#d1fae5';
            if (p === 0) return palette['axis-secondary'];
            if (p > -1.5) return '#fee2e2';
            if (p > -3) return '#fca5a5';
            if (p > -5) return palette['loss'];
            if (p > -10) return palette['accent-red'];
            return '#b91c1c';
          }}
          nodeOpacity={1}
          nodeComponent={({ node }) => {
            const d = node.data as { changePercent?: number; lastPrice?: number };
            const percent = d.changePercent;
            if (percent === undefined) return null;

            let textColor = 'var(--highlight)';
            if (percent > 0 && percent < 5) textColor = 'var(--card-alt)';
            if (percent < 0 && percent > -5) textColor = 'var(--card-alt)';

            const CHAR_RATIO = 0.6;
            const minFont = isMobile ? 4 : 5;
            const maxSize = isMobile ? 11 : 16;
            const symbol = node.id || '';

            // Determine how many chars we can fit — trim symbol if needed
            const availW = node.width * 0.88;
            const availH = node.height * 0.88;
            // Skip labels only for truly microscopic tiles
            const tooSmall = node.width < 8 || node.height < 8;

            // Determine if percent line fits (need enough vertical room for 2 lines)
            const showPercent = !tooSmall && node.height > 22 && node.width > 28;

            // Font sizing — scale to tile
            const maxByHeight = showPercent ? node.height * 0.28 : node.height * 0.42;
            // Start with full symbol to compute font
            const maxByWidthFull = availW / Math.max(symbol.length * CHAR_RATIO, 1);
            let fontSize = Math.min(Math.max(Math.min(maxByWidthFull, maxByHeight), minFont), maxSize);

            // If font is too small with full symbol, trim it to fit at a readable size
            let displaySymbol = symbol;
            if (fontSize < minFont + 1 && symbol.length > 3) {
              // How many chars fit at the minimum readable font?
              const charsAtMin = Math.floor(availW / ((minFont + 1) * CHAR_RATIO));
              if (charsAtMin >= 2) {
                displaySymbol = symbol.slice(0, Math.max(charsAtMin, 2));
                const maxByWidthTrimmed = availW / Math.max(displaySymbol.length * CHAR_RATIO, 1);
                fontSize = Math.min(Math.max(Math.min(maxByWidthTrimmed, maxByHeight), minFont), maxSize);
              }
            }

            const percentFontSize = Math.min(fontSize * 0.82, maxSize * 0.82);

            // Absolute Y positions
            const cx = node.width / 2;
            const cy = node.height / 2;
            const symbolY = showPercent ? cy - fontSize * 0.55 : cy;
            const percentY = cy + percentFontSize * 0.9;

            return (
              <g
                style={{ cursor: 'pointer' }}
                transform={`translate(${node.x},${node.y})`}
                onClick={() => {
                  if (node.id) router.push(`/stock/${encodeURIComponent(String(node.id))}`);
                }}
                onMouseEnter={node.onMouseEnter}
                onMouseMove={node.onMouseMove}
                onMouseLeave={node.onMouseLeave}
              >
                <rect
                  width={node.width}
                  height={node.height}
                  fill={node.color}
                  stroke="var(--card-alt)"
                  strokeWidth={count > 100 ? 1 : 2}
                  rx={count > 100 ? 1 : 3}
                  ry={count > 100 ? 1 : 3}
                />
                {!tooSmall && (
                  <>
                    <text
                      x={cx}
                      y={symbolY}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={fontSize}
                      fontWeight="700"
                      fill={textColor}
                      style={{ pointerEvents: 'none' }}
                    >
                      {displaySymbol}
                    </text>
                    {showPercent && typeof percent === 'number' && (
                      <text
                        x={cx}
                        y={percentY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={percentFontSize}
                        fontWeight="600"
                        fill={textColor}
                        fillOpacity={textColor === 'var(--highlight)' ? 0.95 : 0.85}
                        style={{ pointerEvents: 'none' }}
                      >
                        {percent > 0 ? '+' : ''}{percent.toFixed(1)}%
                      </text>
                    )}
                  </>
                )}
              </g>
            );
          }}
          enableLabel={false}
          theme={{
            tooltip: {
              container: { background: 'transparent', color: 'var(--highlight)', padding: 0, borderRadius: '8px', boxShadow: 'none' },
            },
          }}
          tooltip={({ node }) => {
            const d = (node.data as unknown) as { changePercent: number; lastPrice: number };
            const isPositive = d.changePercent >= 0;
            return (
              <div className="backdrop-blur-md bg-card-alt/90 border border-border p-3 rounded-xl shadow-2xl min-w-[140px]">
                <div className="font-bold text-foreground text-sm tracking-wide mb-1">{node.id}</div>
                <div className="flex items-baseline gap-2">
                  <span className="text-muted-foreground text-xs">₹{d.lastPrice?.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  <span className={`text-sm font-bold ${isPositive ? 'text-gain' : 'text-loss'}`}>
                    {isPositive ? '+' : ''}{d.changePercent?.toFixed(2)}%
                  </span>
                </div>
              </div>
            );
          }}
        />
      </div>
    </div>
  );
});

