'use client';

import { Layers } from 'lucide-react';
import React, { useMemo, useCallback } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from 'recharts';
import { formatCurrency } from '@/lib/format';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PortfolioWaterfallProps {
  startingCapital: number;
  netDeposits: number;
  realizedGains: number;
  dividends: number;
  unrealizedGains: number;
  charges: number;
  tax: number;
  currentEquity: number;
  privacyMode?: boolean;
}

// Internal bar type for waterfall rendering
interface WaterfallBar {
  name: string;
  offset: number;       // invisible base (stacked below)
  value: number;        // visible segment (positive = additive, negative shows as red)
  display: number;      // absolute display value for tooltip
  type: 'start' | 'add' | 'sub' | 'total';
  color: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatShort = (value: number, privacyMode: boolean): string => {
  if (privacyMode) return '••••';
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `₹${(value / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000)    return `₹${(value / 100_000).toFixed(2)}L`;
  if (abs >= 1_000)      return `₹${(value / 1_000).toFixed(1)}K`;
  return `₹${value.toFixed(0)}`;
};

// ─── Custom Tooltip ───────────────────────────────────────────────────────────

const CustomTooltip = ({
  active,
  payload,
  privacyMode,
}: {
  active?: boolean;
  payload?: { payload: WaterfallBar }[];
  privacyMode: boolean;
}) => {
  if (!active || !payload?.length) return null;
  const bar = payload[0].payload;
  const isNegative = bar.type === 'sub';
  const isTotal = bar.type === 'total' || bar.type === 'start';

  return (
    <div className="bg-tooltip/98 border border-border rounded-xl px-4 py-3 shadow-2xl backdrop-blur-md min-w-[170px]">
      <p className="text-[11px] text-muted-foreground mb-2 font-medium">{bar.name}</p>
      <p
        className={`text-base font-bold tabular-nums ${
          isTotal
            ? 'text-primary-text'
            : isNegative
            ? 'text-negative-text'
            : 'text-gain'
        }`}
      >
        {isNegative ? '-' : isTotal ? '' : '+'}{privacyMode ? '••••' : formatCurrency(Math.abs(bar.display), 0, 0)}
      </p>
    </div>
  );
};

// ─── Bar label ────────────────────────────────────────────────────────────────

const BarLabel = ({
  x,
  y,
  width,
  value,
  privacyMode,
  type,
}: {
  x?: number;
  y?: number;
  width?: number;
  value?: number;
  privacyMode: boolean;
  type: WaterfallBar['type'];
}) => {
  if (value === undefined || value === null || Math.abs(value) < 1 || x === undefined || y === undefined || width === undefined) return null;
  const isNeg = type === 'sub';
  const label = formatShort(Math.abs(value), privacyMode);
  return (
    <text
      x={(x ?? 0) + (width ?? 0) / 2}
      y={isNeg ? (y ?? 0) + 14 : (y ?? 0) - 5}
      textAnchor="middle"
      fontSize={9}
      fill={isNeg ? 'var(--loss)' : type === 'total' || type === 'start' ? 'var(--ring)' : 'var(--success-light)'}
    >
      {label}
    </text>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export default function PortfolioWaterfall({
  startingCapital,
  netDeposits,
  realizedGains,
  dividends,
  unrealizedGains,
  charges,
  tax,
  currentEquity,
  privacyMode = false,
}: PortfolioWaterfallProps) {

  const { bars, yDomain } = useMemo(() => {
    let runningTotal = 0;
    const bars: WaterfallBar[] = [];

    const add = (
      name: string,
      amount: number,
      type: WaterfallBar['type'],
      color: string,
    ) => {
      if (amount === 0 && type !== 'total' && type !== 'start') return;
      const isNeg = type === 'sub';
      const offset = isNeg ? runningTotal + amount : runningTotal;
      bars.push({
        name,
        offset: Math.max(0, offset),
        value: Math.abs(amount),
        display: amount,
        type,
        color,
      });
      if (!isNeg) runningTotal += amount;
    };

    // Starting capital (anchor)
    bars.push({
      name: 'Starting Capital',
      offset: 0,
      value: startingCapital,
      display: startingCapital,
      type: 'start',
      color: 'var(--primary)',
    });
    runningTotal = startingCapital;

    add('Net Deposits',      netDeposits,    'add', 'var(--accent-indigo)');   // indigo-500
    add('Realized Gains',   realizedGains,  realizedGains >= 0 ? 'add' : 'sub', realizedGains >= 0 ? 'var(--success)' : 'var(--destructive)');
    if (dividends > 0) {
      add('Dividends',      dividends,      'add', 'var(--warning)');   // amber-500
    }
    add('Unrealized Gains', unrealizedGains, unrealizedGains >= 0 ? 'add' : 'sub', unrealizedGains >= 0 ? 'var(--gain)' : 'var(--loss)');
    add('Charges',          -Math.abs(charges), 'sub', 'var(--destructive)');
    add('Est. Tax',         -Math.abs(tax),     'sub', 'var(--destructive-strong)');

    // Total bar
    bars.push({
      name: 'Current Equity',
      offset: 0,
      value: currentEquity,
      display: currentEquity,
      type: 'total',
      color: 'var(--primary)',
    });

    // Y domain with some headroom
    const allTops = bars.map(b => b.offset + b.value);
    const yMax = Math.max(...allTops) * 1.12;

    return { bars, yDomain: [0, yMax] as [number, number] };
  }, [startingCapital, netDeposits, realizedGains, dividends, unrealizedGains, charges, tax, currentEquity]);

  // Pct of current equity
  const pct = (v: number) =>
    currentEquity > 0 ? ((v / currentEquity) * 100).toFixed(1) + '%' : '—';

  const tooltipRenderer = useCallback(
    (props: object) => <CustomTooltip {...(props as Parameters<typeof CustomTooltip>[0])} privacyMode={privacyMode} />,
    [privacyMode]
  );

  if (privacyMode) return null;

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary/20 to-brand-secondary/20 flex items-center justify-center flex-shrink-0">
          <Layers className="size-[18px] text-primary-text" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-foreground leading-tight">Portfolio Compounding</h3>
        </div>
      </div>

      {/* Breakdown chips */}
      <div className="flex flex-wrap gap-2 text-xs">
        <div className="flex items-center gap-1.5 bg-glass-fill border border-border rounded-lg px-2.5 py-1.5">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <span className="text-muted-foreground">Starting:</span>
          <span className="font-semibold text-primary-light">{formatShort(startingCapital, privacyMode)}</span>
        </div>
        {netDeposits > 0 && (
          <div className="flex items-center gap-1.5 bg-glass-fill border border-border rounded-lg px-2.5 py-1.5">
            <span className="w-2 h-2 rounded-full bg-brand-secondary" />
            <span className="text-muted-foreground">Deposits:</span>
            <span className="font-semibold text-brand-secondary-light">{formatShort(netDeposits, privacyMode)}</span>
          </div>
        )}
        <div className="flex items-center gap-1.5 bg-glass-fill border border-border rounded-lg px-2.5 py-1.5">
          <span className={`w-2 h-2 rounded-full ${realizedGains >= 0 ? 'bg-success' : 'bg-negative'}`} />
          <span className="text-muted-foreground">Realized:</span>
          <span className={`font-semibold ${realizedGains >= 0 ? 'text-success-light' : 'text-negative-light'}`}>
            {formatShort(realizedGains, privacyMode)} <span className="text-dim font-normal">({pct(realizedGains)})</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5 bg-glass-fill border border-border rounded-lg px-2.5 py-1.5">
          <span className={`w-2 h-2 rounded-full ${unrealizedGains >= 0 ? 'bg-chart-6-text' : 'bg-caution-text'}`} />
          <span className="text-muted-foreground">Unrealized:</span>
          <span className={`font-semibold ${unrealizedGains >= 0 ? 'text-chart-6-light' : 'text-caution-light'}`}>
            {formatShort(unrealizedGains, privacyMode)} <span className="text-dim font-normal">({pct(unrealizedGains)})</span>
          </span>
        </div>
        {dividends > 0 && (
          <div className="flex items-center gap-1.5 bg-glass-fill border border-border rounded-lg px-2.5 py-1.5">
            <span className="w-2 h-2 rounded-full bg-warning" />
            <span className="text-muted-foreground">Dividends:</span>
            <span className="font-semibold text-warning-light">{formatShort(dividends, privacyMode)}</span>
          </div>
        )}
        <div className="flex items-center gap-1.5 bg-glass-fill border border-border rounded-lg px-2.5 py-1.5">
          <span className="w-2 h-2 rounded-full bg-negative" />
          <span className="text-muted-foreground">Charges + Tax:</span>
          <span className="font-semibold text-negative-light">-{formatShort(charges + tax, privacyMode)}</span>
        </div>
      </div>

      {/* Chart */}
      <div className="w-full overflow-x-auto scroll-fade-x scroll-fade-[12px]">
        <div style={{ minWidth: 480 }}>
          <ResponsiveContainer width="100%" height={360}>
            <BarChart data={bars} margin={{ top: 24, right: 16, left: 0, bottom: 4 }} barCategoryGap="25%">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: 'var(--muted-foreground)', fontSize: 9 }}
                axisLine={{ stroke: 'var(--border)' }}
                tickLine={false}
                interval={0}
              />
              <YAxis
                domain={yDomain}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={v => formatShort(v, privacyMode)}
                width={60}
              />
              <Tooltip content={tooltipRenderer} cursor={{ fill: 'color-mix(in srgb, var(--highlight) 3%, transparent)' }} />

              {/* Invisible offset (base) */}
              <Bar dataKey="offset" stackId="wf" fill="transparent" legendType="none" />

              {/* Visible bar segment */}
              <Bar
                dataKey="value"
                stackId="wf"
                radius={[4, 4, 0, 0]}
                maxBarSize={72}
                animationDuration={850}
                animationBegin={180}
                animationEasing="ease-out"
              >
                {bars.map((bar, i) => (
                  <Cell key={i} fill={bar.color} fillOpacity={bar.type === 'start' || bar.type === 'total' ? 0.9 : 0.75} />
                ))}
                <LabelList
                  dataKey="display"
                  content={(labelProps) => {
                    const { x, y, width, value, index } = labelProps as {
                      x?: number; y?: number; width?: number; value?: number; index?: number;
                    };
                    if (index === undefined) return null;
                    const bar = bars[index];
                    if (!bar) return null;
                    return (
                      <BarLabel
                        x={x}
                        y={y}
                        width={width}
                        value={value}
                        privacyMode={privacyMode}
                        type={bar.type}
                      />
                    );
                  }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
