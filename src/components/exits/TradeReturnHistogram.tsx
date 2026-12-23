'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from 'recharts';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChartBar } from '@fortawesome/free-solid-svg-icons';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import type { ExitRecord } from '@/lib/exits';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TradeReturnHistogramProps {
  exits: ExitRecord[];
}

type ReturnMode = 'gross' | 'net';

interface Bucket {
  label: string;
  min: number;
  max: number;
  color: string;
}

interface ChartDataPoint {
  label: string;
  count: number;
  color: string;
  isWin: boolean;
}

// ─── Constants ─────────────────────────────────────────────────────────────────

const BUCKETS: Bucket[] = [
  { label: '< -30%',       min: -Infinity, max: -30,   color: '#7f1d1d' },  // red-900
  { label: '-30 to -25%',  min: -30,       max: -25,   color: '#991b1b' },  // red-800
  { label: '-25 to -20%',  min: -25,       max: -20,   color: '#b91c1c' },  // red-700
  { label: '-20 to -15%',  min: -20,       max: -15,   color: '#dc2626' },  // red-600
  { label: '-15 to -10%',  min: -15,       max: -10,   color: 'var(--destructive)' },  // red-500
  { label: '-10 to -5%',   min: -10,       max: -5,    color: 'var(--loss)' },  // red-400
  { label: '-5 to 0%',     min: -5,        max: 0,     color: '#fca5a5' },  // red-300
  { label: '0 to +5%',     min: 0,         max: 5,     color: '#a7f3d0' },  // emerald-200
  { label: '+5 to +10%',   min: 5,         max: 10,    color: '#6ee7b7' },  // emerald-300
  { label: '+10 to +20%',  min: 10,        max: 20,    color: 'var(--gain)' },  // emerald-400
  { label: '+20 to +30%',  min: 20,        max: 30,    color: 'var(--success)' },  // emerald-500
  { label: '+30 to +40%',  min: 30,        max: 40,    color: '#059669' },  // emerald-600
  { label: '+40 to +60%',  min: 40,        max: 60,    color: '#047857' },  // emerald-700
  { label: '+60 to +100%', min: 60,        max: 100,   color: '#065f46' },  // emerald-800
  { label: '> +100%',      min: 100,       max: Infinity, color: '#064e3b' }, // emerald-900
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function getReturnPercent(exit: ExitRecord, mode: ReturnMode): number {
  if (mode === 'net' && exit.netGainLoss !== undefined && exit.netGainLoss !== null) {
    const costBasis = exit.buyPrice * exit.quantity;
    return costBasis > 0 ? (exit.netGainLoss / costBasis) * 100 : 0;
  }
  return exit.changePercent;
}

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

const CustomTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: ChartDataPoint }[];
}) => {
  if (!active || !payload?.length) return null;
  const { label, count, isWin } = payload[0].payload;
  return (
    <div className="bg-tooltip/98 border border-border rounded-xl px-4 py-3 shadow-2xl backdrop-blur-md min-w-[140px]">
      <p className="text-xs text-muted-foreground mb-1.5 font-medium">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${isWin ? 'text-gain' : 'text-negative-text'}`}>
        {count} trade{count !== 1 ? 's' : ''}
      </p>
    </div>
  );
};

// ─── Stat Chip ────────────────────────────────────────────────────────────────

const StatChip = ({
  label,
  value,
  color = 'text-foreground',
}: {
  label: string;
  value: string;
  color?: string;
}) => (
  <div className="bg-glass-fill border border-border rounded-lg px-3 py-2 flex flex-col min-w-[90px]">
    <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{label}</span>
    <span className={`text-sm font-bold tabular-nums leading-snug ${color}`}>{value}</span>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TradeReturnHistogram({ exits }: TradeReturnHistogramProps) {
  const [mode, setMode] = useState<ReturnMode>('gross');

  const { chartData, stats, medianWin, medianLoss } = useMemo(() => {
    if (!exits || exits.length === 0) {
      return {
        chartData: BUCKETS.map(b => ({ label: b.label, count: 0, color: b.color, isWin: b.min >= 0 })),
        stats: { total: 0, wins: 0, winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0 },
        medianWin: 0,
        medianLoss: 0,
      };
    }

    const returns = exits.map(e => getReturnPercent(e, mode));

    // Bucket counts
    const bucketCounts = BUCKETS.map(b => ({
      label: b.label,
      count: returns.filter(r => r >= b.min && r < b.max).length,
      color: b.color,
      isWin: b.min >= 0,
    }));

    // Stats
    const wins = returns.filter(r => r >= 0);
    const losses = returns.filter(r => r < 0);
    const total = returns.length;
    const winRate = total > 0 ? (wins.length / total) * 100 : 0;
    const avgWin = wins.length > 0 ? wins.reduce((s, v) => s + v, 0) / wins.length : 0;
    const avgLoss = losses.length > 0 ? losses.reduce((s, v) => s + v, 0) / losses.length : 0;
    // Expectancy = winRate × avgWin + lossRate × avgLoss
    const expectancy = (winRate / 100) * avgWin + ((100 - winRate) / 100) * avgLoss;

    return {
      chartData: bucketCounts,
      stats: { total, wins: wins.length, winRate, avgWin, avgLoss, expectancy },
      medianWin: median(wins),
      medianLoss: median(losses),
    };
  }, [exits, mode]);

  const maxCount = Math.max(...chartData.map(d => d.count), 1);

  if (!exits || exits.length === 0) {
    return (
      <div className="h-[500px] flex flex-col items-center justify-center text-dim gap-3">
        <FontAwesomeIcon icon={faChartBar} className="text-4xl text-line" />
        <p className="text-sm">No exits to display</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-success/20 to-negative/20 flex items-center justify-center flex-shrink-0">
            <FontAwesomeIcon icon={faChartBar} className="text-gain text-lg" />
          </div>
          <h3 className="text-sm font-bold text-foreground leading-tight">Return Distribution</h3>
        </div>
        <ToggleButtonGroup
          value={mode}
          exclusive
          onChange={(_, v) => v && setMode(v as ReturnMode)}
          size="small"
          sx={{ '& .MuiToggleButton-root': { color: 'var(--muted-foreground)', borderColor: 'var(--border)', fontSize: '11px', padding: '3px 10px', textTransform: 'none', '&.Mui-selected': { color: 'var(--highlight)', backgroundColor: 'var(--glass-edge)' } } }}
        >
          <ToggleButton value="gross">Gross %</ToggleButton>
          <ToggleButton value="net">Net %</ToggleButton>
        </ToggleButtonGroup>
      </div>

      {/* Stat chips */}
      <div className="flex flex-wrap gap-2">
        <StatChip label="Total Exits" value={String(stats.total)} />
        <StatChip
          label="Win Rate"
          value={`${stats.winRate.toFixed(1)}%`}
          color={stats.winRate >= 50 ? 'text-gain' : 'text-negative-text'}
        />
        <StatChip
          label="Avg Winner"
          value={`+${stats.avgWin.toFixed(1)}%`}
          color="text-gain"
        />
        <StatChip
          label="Avg Loser"
          value={`${stats.avgLoss.toFixed(1)}%`}
          color="text-negative-text"
        />
        <StatChip
          label="Median Win"
          value={`+${medianWin.toFixed(1)}%`}
          color="text-gain"
        />
        <StatChip
          label="Median Loss"
          value={`${medianLoss.toFixed(1)}%`}
          color="text-negative-text"
        />
        <StatChip
          label="Expectancy"
          value={`${stats.expectancy >= 0 ? '+' : ''}${stats.expectancy.toFixed(1)}%`}
          color={stats.expectancy >= 0 ? 'text-gain' : 'text-negative-text'}
        />
      </div>

      {/* Chart */}
      <div className="w-full overflow-x-auto">
        <div style={{ minWidth: 640 }}>
          <ResponsiveContainer width="100%" height={380}>
            <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 40 }} barCategoryGap="15%">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: 'var(--muted-foreground)', fontSize: 9 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
                angle={-40}
                textAnchor="end"
                interval={0}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v: number) => String(v)}
                domain={[0, maxCount + 1]}
                label={{ value: 'Trades', angle: -90, position: 'insideLeft', offset: 10, style: { fill: 'var(--dim)', fontSize: 10 } }}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: 'color-mix(in srgb, var(--highlight) 4%, transparent)' }} />
              {/* Median reference lines */}
              {medianWin !== 0 && (
                <ReferenceLine
                  x={chartData.find(d => {
                    const b = BUCKETS.find(b2 => medianWin >= b2.min && medianWin < b2.max);
                    return b && d.label === b.label;
                  })?.label}
                  stroke="var(--gain)"
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                  label={{ value: 'Median Win', position: 'top', fill: 'var(--gain)', fontSize: 10 }}
                />
              )}
              {medianLoss !== 0 && (
                <ReferenceLine
                  x={chartData.find(d => {
                    const b = BUCKETS.find(b2 => medianLoss >= b2.min && medianLoss < b2.max);
                    return b && d.label === b.label;
                  })?.label}
                  stroke="var(--loss)"
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                  label={{ value: 'Median Loss', position: 'top', fill: 'var(--loss)', fontSize: 10 }}
                />
              )}
              <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={52}>
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
