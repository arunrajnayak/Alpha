'use client';

import { colors as palette } from '@/lib/designTokens';
import { useState, useMemo } from 'react';
import { ResponsivePie } from '@nivo/pie';
import { formatNumber } from '@/lib/format';
import { SectorAllocation } from '@/lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSort, faSortUp, faSortDown } from '@fortawesome/free-solid-svg-icons';

interface SectorAllocationChartProps {
  allocations: SectorAllocation[];
  privacyMode?: boolean;
}

// Color palette for sectors
const SECTOR_COLORS: Record<string, string> = {
  'Financial Services': palette['accent-violet'], // Violet
  'Engineering & Capital Goods': palette['accent-blue'], // Blue
  'Software Services': palette['accent-cyan'], // Cyan
  'Chemicals': palette['accent-emerald'], // Emerald
  'Healthcare': '#F43F5E', // Rose
  'FMCG': palette['accent-amber'], // Amber
  'Metals': palette['accent-indigo'], // Indigo
  'Real Estate': '#EC4899', // Pink
  'IT': '#14B8A6', // Teal
  'Energy': palette['accent-red'], // Red
  'Textiles': '#A855F7', // Purple
  'Retail': '#22C55E', // Green
  'Trading': '#0EA5E9', // Sky
  'Auto Ancillary': '#F97316', // Orange
  'Logistics': palette['axis-secondary'], // Slate
  'Media & Entertainment': '#D946EF', // Fuchsia
  'Telecom': '#84CC16', // Lime
  'Consumer Durables': '#FACC15', // Yellow
  'Defence': '#78716C', // Stone
  'Unknown': '#475569', // Gray
};

// Short names for labels
const SHORT_SECTOR_NAMES: Record<string, string> = {
  'Financial Services': 'Financials',
  'Engineering & Capital Goods': 'Capex',
  'Software Services': 'Software',
  'Chemicals': 'Chem',
  'Healthcare': 'Health',
  'FMCG': 'FMCG',
  'Metals': 'Metals',
  'Real Estate': 'Realty',
  'IT': 'IT',
  'Energy': 'Energy',
  'Textiles': 'Textile',
  'Retail': 'Retail',
  'Trading': 'Trade',
  'Auto Ancillary': 'Auto',
  'Logistics': 'Logistic',
  'Media & Entertainment': 'Media',
  'Telecom': 'Telecom',
  'Consumer Durables': 'Consumer',
  'Defence': 'Defence',
  'Tourism & Hospitality': 'Tourism',
  'Education & Training': 'Education',
  'Dairy Products': 'Dairy',
};

function getSectorLabel(sector: string): string {
    return SHORT_SECTOR_NAMES[sector] || sector;
}

function getSectorColor(sector: string): string {
  return SECTOR_COLORS[sector] || `hsl(${sector.charCodeAt(0) * 10 % 360}, 60%, 50%)`;
}

type SortKey = 'allocation' | 'count' | 'sector';
type SortDirection = 'asc' | 'desc';

export default function SectorAllocationChart({ allocations, privacyMode }: SectorAllocationChartProps) {
  const [sortKey, setSortKey] = useState<SortKey>('allocation');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection(key === 'sector' ? 'asc' : 'desc');
    }
  };

  const sortedAllocations = useMemo(() => {
    if (!allocations) return [];
    return [...allocations].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'allocation') {
        cmp = a.allocation - b.allocation;
      } else if (sortKey === 'count') {
        cmp = a.count - b.count;
      } else if (sortKey === 'sector') {
        cmp = a.sector.localeCompare(b.sector);
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [allocations, sortKey, sortDirection]);

  // Prepare data for pie chart (always ordered by allocation descending)
  const pieData = useMemo(() => {
    if (!allocations) return [];
    return [...allocations]
      .sort((a, b) => b.allocation - a.allocation)
      .map(a => ({
        id: a.sector,
        label: a.sector,
        value: a.value,
        allocation: a.allocation,
        count: a.count,
        dayChangePercent: a.dayChangePercent,
        color: getSectorColor(a.sector),
      }));
  }, [allocations]);

  if (!allocations || allocations.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-dim">
        No sector data available
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start w-full">
      {/* Donut Chart (Left Side) */}
      <div className="w-full lg:col-span-6 h-[380px] lg:h-[400px] relative">
        <ResponsivePie
          data={pieData}
          margin={{ top: 20, right: 20, bottom: 20, left: 20 }}
          innerRadius={0.45}
          padAngle={2}
          cornerRadius={8}
          activeOuterRadiusOffset={8}
          colors={{ datum: 'data.color' }}
          borderWidth={0}
          enableArcLinkLabels={false}
          arcLabelsSkipAngle={10}
          arcLabelsTextColor="var(--highlight)"
          arcLabel={d => {
            if (d.data.allocation > 5) {
              return `${getSectorLabel(d.id as string)}\n(${d.data.allocation.toFixed(0)}%)`;
            }
            return '';
          }}
          theme={{
            labels: {
              text: {
                fontWeight: 600,
                fontSize: 11,
                textShadow: '0px 0px 2px color-mix(in srgb, var(--overlay) 40%, transparent)',
              },
            },
          }}
          tooltip={({ datum }) => (
            <div className="backdrop-blur-md bg-card-alt/95 border border-border px-3 py-2 rounded-lg shadow-xl">
              <div className="flex items-center gap-2 mb-1">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: datum.color }}
                />
                <span className="font-semibold text-foreground text-sm">{getSectorLabel(datum.id as string)}</span>
              </div>
              <div className="space-y-0.5 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Allocation</span>
                  <span className="text-foreground font-medium">{datum.data.allocation.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Value</span>
                  <span className="text-foreground font-mono">
                    {privacyMode ? '****' : `₹${formatNumber(datum.value, 0, 0)}`}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Stocks</span>
                  <span className="text-foreground">{datum.data.count}</span>
                </div>
              </div>
            </div>
          )}
          legends={[]}
          motionConfig="gentle"
        />
      </div>

      {/* Table (Right Side) */}
      <div className="w-full lg:col-span-6 flex flex-col h-[380px] lg:h-[400px] rounded-xl border border-border-subtle bg-inset/40 overflow-hidden shadow-inner">
        <div className="overflow-y-auto flex-1 custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-card-alt/95 backdrop-blur-md border-b border-border text-muted-foreground text-[11px] uppercase tracking-wider select-none">
              <tr>
                <th
                  scope="col"
                  onClick={() => handleSort('sector')}
                  className="py-3 px-3.5 font-semibold cursor-pointer hover:text-foreground transition-colors"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Sector</span>
                    {sortKey === 'sector' ? (
                      <FontAwesomeIcon icon={sortDirection === 'asc' ? faSortUp : faSortDown} className="text-primary-text text-xs" />
                    ) : (
                      <FontAwesomeIcon icon={faSort} className="text-disabled text-[10px]" />
                    )}
                  </div>
                </th>
                <th
                  scope="col"
                  onClick={() => handleSort('count')}
                  className="py-3 px-3 font-semibold text-center cursor-pointer hover:text-foreground transition-colors w-20"
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>Stocks</span>
                    {sortKey === 'count' ? (
                      <FontAwesomeIcon icon={sortDirection === 'asc' ? faSortUp : faSortDown} className="text-primary-text text-xs" />
                    ) : (
                      <FontAwesomeIcon icon={faSort} className="text-disabled text-[10px]" />
                    )}
                  </div>
                </th>
                <th
                  scope="col"
                  onClick={() => handleSort('allocation')}
                  className="py-3 px-3.5 font-semibold text-right cursor-pointer hover:text-foreground transition-colors w-44 sm:w-56"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Weight</span>
                    {sortKey === 'allocation' ? (
                      <FontAwesomeIcon icon={sortDirection === 'asc' ? faSortUp : faSortDown} className="text-primary-text text-xs" />
                    ) : (
                      <FontAwesomeIcon icon={faSort} className="text-disabled text-[10px]" />
                    )}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {sortedAllocations.map(a => {
                const color = getSectorColor(a.sector);
                return (
                  <tr key={a.sector} className="hover:bg-highlight/[0.04] transition-colors group">
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm transition-transform group-hover:scale-125"
                          style={{ backgroundColor: color }}
                        />
                        <span className="text-foreground font-medium truncate" title={a.sector}>
                          {a.sector}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center text-subtle font-mono">
                      <span className="px-2 py-0.5 rounded-md bg-highlight/[0.03] border border-border-subtle">
                        {a.count}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <span className="text-foreground font-semibold font-mono">
                          {a.allocation.toFixed(1)}%
                        </span>
                        <div className="w-20 sm:w-32 h-1.5 bg-muted rounded-full overflow-hidden shrink-0 hidden sm:block">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, a.allocation)}%`,
                              backgroundColor: color,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
