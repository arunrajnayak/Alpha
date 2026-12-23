'use client';

import { colors as palette } from '@/lib/designTokens';
import { memo, useMemo } from 'react';
import { ResponsiveTreeMap } from '@nivo/treemap';
import { motion } from 'framer-motion';

interface IndexSummary {
  name: string;
  shortName: string;
  category: string;
  value: number;
  change: number;
  changePercent: number;
}

interface SectoralHeatmapProps {
  indices: IndexSummary[];
  isMobile: boolean;
  onSelectIndex?: (indexName: string) => void;
}

export default memo(function SectoralHeatmap({ indices, isMobile, onSelectIndex }: SectoralHeatmapProps) {
  // Filter for sectoral indices that actually have data
  const sectoralIndices = useMemo(() => {
    return indices
      .filter((c) => c.category === 'sectoral' && c.value > 0)
      // Keep full index name so clicking can select the index
      .map((c) => ({
        fullName: c.name,
        name: c.shortName || c.name.replace(/^NIFTY\s+/i, ''),
        value: 1, // Equal weight for all sectors
        changePercent: c.changePercent,
        lastPrice: c.value,
      }))
      // Sort so highest gainers appear first in the map
      .sort((a, b) => b.changePercent - a.changePercent);
  }, [indices]);

  if (!sectoralIndices || sectoralIndices.length === 0) return null;

  const treeData = {
    name: 'Sectors',
    color: 'transparent',
    children: sectoralIndices,
  };

  return (
    <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-1 flex flex-col" style={{ height: isMobile ? '350px' : '400px' }}>
      <div className="px-3.5 pt-3.5 sm:px-5 sm:pt-5 pb-2 shrink-0 flex items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Sectoral Heatmap</h3>
        {onSelectIndex && (
          <span className="text-[11px] text-dim hidden sm:inline">Click any sector to view its constituents</span>
        )}
      </div>
      <div className="flex-1 w-full min-h-0" style={{ color: 'var(--overlay)' }}>
        <ResponsiveTreeMap
          data={treeData}
          identity="name"
          value="value"
          margin={{ top: 0, right: 4, bottom: 4, left: 4 }}
          labelSkipSize={isMobile ? 40 : 28}
          innerPadding={2}
          outerPadding={2}
          colors={(node) => {
            const d = node.data as { changePercent?: number };
            const p = d.changePercent;
            if (p === undefined) return 'transparent';
            if (p >= 10) return '#059669'; // Emerald 600
            if (p >= 5) return palette['accent-emerald'];  // Emerald 500
            if (p >= 3) return palette['gain'];  // Emerald 400
            if (p >= 1.5) return '#6ee7b7'; // Emerald 300
            if (p > 0) return '#d1fae5';   // Emerald 100
            
            if (p === 0) return palette['axis-secondary']; // Slate 500
            
            // Loss colors (matching PortfolioHeatmap)
            if (p > -1.5) return '#fee2e2'; // Red 100
            if (p > -3) return '#fca5a5';   // Red 300
            if (p > -5) return palette['loss'];   // Red 400
            if (p > -10) return palette['accent-red'];  // Red 500
            return '#b91c1c';                     // Red 700
          }}
          nodeOpacity={1}
          nodeComponent={({ node }) => {
            const nodeData = node.data as { changePercent?: number; fullName?: string; name?: string };
            const percent = nodeData.changePercent;
            if (percent === undefined) return null;
            
            // Determine text color based on background brightness
            let textColor = 'var(--highlight)';
            if (percent > 0 && percent < 5) textColor = 'var(--card-alt)'; // Dark text for < 5% gain
            if (percent < 0 && percent > -5) textColor = 'var(--card-alt)'; // Dark text for < 5% loss
            const showSymbol = node.width > 35 && node.height > 30;
            const showPercent = node.width > 45 && node.height > 45;
            const targetName = nodeData.fullName || `NIFTY ${node.id}`;
            
            return (
              <motion.g 
                key={node.id}
                initial={{ opacity: 0, scale: 0.9, x: node.x, y: node.y }}
                animate={{ opacity: 1, scale: 1, x: node.x, y: node.y }}
                transition={{ 
                  type: "spring", 
                  damping: 20, 
                  stiffness: 300, 
                  delay: (node.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % 20) / 100 
                }}
                style={{ cursor: onSelectIndex ? 'pointer' : 'default' }}
                onMouseEnter={node.onMouseEnter} 
                onMouseMove={node.onMouseMove} 
                onMouseLeave={node.onMouseLeave} 
                onClick={() => {
                  if (onSelectIndex && targetName) {
                    onSelectIndex(targetName);
                  }
                }}
              >
                <rect width={node.width} height={node.height} fill={node.color} stroke="var(--card-alt)" strokeWidth={3} rx={4} ry={4} />
                {showSymbol && (
                  <text x={node.width / 2} y={node.height / 2} textAnchor="middle" dominantBaseline="middle" style={{ pointerEvents: 'none' }}>
                    <tspan x={node.width / 2} dy={showPercent ? "-0.7em" : "0.3em"} fontSize={Math.min(node.width / 5, isMobile ? 8 : 11)} fontWeight="700" fill={textColor}>{node.id}</tspan>
                    {showPercent && typeof percent === 'number' && (
                      <tspan x={node.width / 2} dy="1.5em" fontSize={Math.min(node.width / 5, isMobile ? 8 : 11)} fontWeight="600" fill={textColor} fillOpacity={textColor === 'var(--highlight)' ? 0.9 : 0.8}>{percent > 0 ? '+' : ''}{percent.toFixed(2)}%</tspan>
                    )}
                  </text>
                )}
              </motion.g>
            );
          }}
          enableLabel={false}
          theme={{ tooltip: { container: { background: 'transparent', color: 'var(--highlight)', padding: 0, borderRadius: '8px', boxShadow: 'none' } } }}
          tooltip={({ node }) => {
            const d = node.data as any as { name: string; fullName?: string; changePercent?: number; lastPrice?: number };
            const p = d.changePercent;
            
            if (p === undefined || d.lastPrice === undefined) return null;

            const isPositive = p >= 0;
            return (
              <div className="backdrop-blur-md bg-card-alt/90 border border-border p-3 rounded-xl shadow-2xl min-w-[160px]">
                 <div className="flex items-center gap-4 mb-2">
                    <span className="font-bold text-foreground text-sm tracking-wide">{d.fullName || d.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-accent/50 text-muted-foreground">Sector</span>
                 </div>
                 
                 <div className="flex items-baseline gap-1 mt-1">
                    <span className={`text-lg font-bold ${isPositive ? 'text-gain' : 'text-loss'}`}>
                        {isPositive ? '+' : ''}{p.toFixed(2)}%
                    </span>
                 </div>
                 
                 <div className="mt-2 pt-2 border-t border-border-subtle flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span>Value</span>
                        <span className="text-foreground font-mono">{d.lastPrice.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                    </div>
                 </div>

                 {onSelectIndex && (
                   <div className="mt-2 pt-1.5 border-t border-border-subtle text-[10px] text-primary-text font-medium">
                     Click to view constituents &rarr;
                   </div>
                 )}
              </div>
            );
          }}
        />
      </div>
    </div>
  );
});
