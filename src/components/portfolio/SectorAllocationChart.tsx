'use client';

import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatNumber } from '@/lib/format';
import { SectorAllocation } from '@/lib/types';
import { getSectorColor, getSectorLabel } from '@/lib/sector-display';

interface SectorAllocationChartProps {
  allocations: SectorAllocation[];
  privacyMode?: boolean;
}

interface SectorPieDatum {
  id: string;
  label: string;
  value: number;
  allocation: number;
  count: number;
  dayChangePercent: number;
  color: string;
}

const RADIAN = Math.PI / 180;

function renderArcLabel(props: {
  cx?: number;
  cy?: number;
  midAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
  payload?: SectorPieDatum;
}) {
  const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, payload } = props;
  if (!payload || payload.allocation <= 5) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.52;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  return (
    <text
      x={x}
      y={y}
      fill="var(--highlight)"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={11}
      fontWeight={600}
      style={{
        textShadow: '0px 0px 2px color-mix(in srgb, var(--shadow-ink) 40%, transparent)',
        pointerEvents: 'none',
      }}
    >
      <tspan x={x} dy="-0.45em">{getSectorLabel(payload.id)}</tspan>
      <tspan x={x} dy="1.15em">({payload.allocation.toFixed(0)}%)</tspan>
    </text>
  );
}

function SectorTooltip({
  active,
  payload,
  privacyMode,
}: {
  active?: boolean;
  payload?: Array<{ payload: SectorPieDatum }>;
  privacyMode?: boolean;
}) {
  if (!active || !payload?.length) return null;
  const datum = payload[0].payload;

  return (
    <div className="backdrop-blur-md bg-card-alt/95 border border-border px-3 py-2 rounded-lg shadow-xl">
      <div className="flex items-center gap-2 mb-1">
        <div
          className="w-3 h-3 rounded-full"
          style={{ backgroundColor: datum.color }}
        />
        <span className="font-semibold text-foreground text-sm">{getSectorLabel(datum.id)}</span>
      </div>
      <div className="space-y-0.5 text-xs">
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Allocation</span>
          <span className="text-foreground font-medium">{datum.allocation.toFixed(1)}%</span>
        </div>
        {!privacyMode && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Value</span>
            <span className="text-foreground font-mono">
              ₹{formatNumber(datum.value, 0, 0)}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Stocks</span>
          <span className="text-foreground">{datum.count}</span>
        </div>
      </div>
    </div>
  );
}

export default function SectorAllocationChart({ allocations, privacyMode }: SectorAllocationChartProps) {
  const sortedAllocations = useMemo(() => {
    if (!allocations) return [];
    return [...allocations].sort((a, b) => b.allocation - a.allocation);
  }, [allocations]);

  // Prepare data for pie chart (always ordered by allocation descending)
  const pieData = useMemo<SectorPieDatum[]>(
    () =>
      sortedAllocations.map(a => ({
        id: a.sector,
        label: a.sector,
        value: a.value,
        allocation: a.allocation,
        count: a.count,
        dayChangePercent: a.dayChangePercent,
        color: getSectorColor(a.sector),
      })),
    [sortedAllocations]
  );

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
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <PieChart margin={{ top: 12, right: 12, bottom: 12, left: 12 }}>
            <Pie
              data={pieData}
              dataKey="value"
              nameKey="id"
              cx="50%"
              cy="50%"
              innerRadius="42%"
              outerRadius="92%"
              paddingAngle={2}
              cornerRadius={8}
              stroke="none"
              label={renderArcLabel}
              labelLine={false}
            >
              {pieData.map((entry) => (
                <Cell key={entry.id} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<SectorTooltip privacyMode={privacyMode} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* Table (Right Side) */}
      <div className="w-full lg:col-span-6 flex flex-col h-[380px] lg:h-[400px] rounded-xl border border-border-subtle bg-inset/40 overflow-hidden shadow-inner">
        <div className="overflow-y-auto scroll-fade-b scroll-fade-[16px] flex-1 custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-card-alt/95 backdrop-blur-md border-b border-border text-muted-foreground text-[11px] uppercase tracking-wider select-none">
              <tr>
                <th scope="col" className="py-3 px-3.5 font-semibold">
                  Sector
                </th>
                <th scope="col" className="py-3 px-3 font-semibold text-center w-20">
                  Stocks
                </th>
                <th scope="col" className="py-3 px-3.5 font-semibold text-right w-44 sm:w-56">
                  Weight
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
                            className="h-full w-full origin-left rounded-full transition-transform duration-300"
                            style={{
                              transform: `scaleX(${Math.min(1, Math.max(0, a.allocation / 100))})`,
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
