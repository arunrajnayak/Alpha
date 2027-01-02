'use client';

import { SummaryGrid } from './SummaryGrid';
import { memo, useContext, useId, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  BadgeIndianRupee,
  ChartColumn,
  ChartLine,
  Equal,
  HandCoins,
  Receipt,
  Scale,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import AnimatedNumber from '../ui/AnimatedNumber';
import { RevealContent } from '../ui/MotionPrimitives';
import { CardDelay, ViewportCard } from '../ui/CardReveals';
import { motion } from 'motion/react';
import { cardContentVariants } from '@/lib/ui-motion';
import AnimatedBar from '../ui/AnimatedBar';

// ============================================================================
// Types
// ============================================================================

interface ChartCardsProps {
    totalCurrentValue: number;
    currentNAV: number;
    currentDD: number;
    totalInvested: number;
    costBasis?: number;
    dashboardHistory?: {
        date: string;
        totalEquity?: number;
        portfolioNAV?: number;
        drawdown?: number | null;
    }[];
    chartData?: {
        date: Date | string;
        totalEquity?: number;
        portfolioNAV?: number;
        drawdown?: number | null;
    }[];
    privacyMode?: boolean;
    fourthCard?: ReactNode;
}

export interface PnLRowProps {
    realizedPnL: number;
    unrealizedPnL: number;
    totalCharges: number;
    totalTax: number;
    dividends?: number; // upcoming feature
    privacyMode?: boolean;
}

interface XirrCardProps {
    xirrValue: number;
    totalCharges?: number;
    totalTax?: number;
    totalInvested?: number;
    privacyMode?: boolean;
}

interface CagrCardProps {
    cagrValue: number | null;
    totalCharges?: number;
    totalTax?: number;
    totalInvested?: number;
    privacyMode?: boolean;
}

interface AlphaCardProps {
    cagrValue: number | null;
    niftyCagr: number | null;
    nifty500M50Cagr: number | null;
    niftyMidcapCagr: number | null;
    niftySmallcapCagr: number | null;
}

interface MetricsComboCardProps {
    xirrValue: number;
    cagrValue: number | null;
    totalCharges: number;
    totalTax: number;
    totalInvested: number;
    totalDividends?: number;
    niftyCagr: number | null;
    nifty500M50Cagr: number | null;
    niftyMidcapCagr: number | null;
    niftySmallcapCagr: number | null;
    privacyMode?: boolean;
}

// ============================================================================
// Helpers
// ============================================================================

// Mini pure SVG sparkline widget — zero-bundle-size, instant SSR, cross-browser line draw + area fade
const SvgSparkline = memo(({ data, dataKey, color }: { data?: any[], dataKey: string, color: string }) => {
  const delay = useContext(CardDelay);
  const visible = delay !== null;
  const gradId = useId();

  if (!data || data.length < 2) return null;

  // Downsample to at most 50 points for lightweight SVG rendering
  const step = Math.max(1, Math.floor(data.length / 50));
  const points: number[] = [];
  for (let i = 0; i < data.length; i += step) {
    const val = data[i]?.[dataKey];
    if (typeof val === 'number' && !isNaN(val)) {
      points.push(val);
    }
  }
  const lastVal = data[data.length - 1]?.[dataKey];
  if (typeof lastVal === 'number' && !isNaN(lastVal) && points[points.length - 1] !== lastVal) {
    points.push(lastVal);
  }

  if (points.length < 2) return null;

  let min = Math.min(...points);
  let max = Math.max(...points);

  if (min === max) {
    min -= 1;
    max += 1;
  } else {
    const pad = (max - min) * 0.05;
    min -= pad;
    max += pad;
  }

  const width = 300;
  const height = 80;
  const range = max - min;

  const coords = points.map((val, idx) => {
    const x = ((idx / (points.length - 1)) * width).toFixed(1);
    const y = (height - ((val - min) / range) * height).toFixed(1);
    return `${x},${y}`;
  });

  const pathD = `M ${coords.join(' L ')}`;
  const areaD = `${pathD} L ${width},${height} L 0,${height} Z`;

  return (
    <div
      data-sparkline=""
      className="absolute bottom-0 left-0 right-0 h-[76px] opacity-30 pointer-events-none overflow-hidden"
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={color} stopOpacity={0.8} />
            <stop offset="95%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <path
          d={areaD}
          fill={`url(#${gradId})`}
          style={{
            opacity: visible ? 1 : 0,
            transitionProperty: 'opacity',
            transitionDuration: '700ms',
            transitionDelay: `${(delay ?? 0) + 0.45}s`,
            transitionTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
          }}
        />
        <path
          d={pathD}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1"
          strokeDashoffset={visible ? 0 : 1}
          style={{
            transitionProperty: 'stroke-dashoffset',
            transitionDuration: '1100ms',
            transitionDelay: `${(delay ?? 0) + 0.2}s`,
            transitionTimingFunction: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
          }}
        />
      </svg>
    </div>
  );
});
SvgSparkline.displayName = 'SvgSparkline';

// Shared card shell for P/L row items
const PnLCard = memo(function PnLCard({
    label,
    icon: Icon,
    iconBg,
    iconColor,
    value,
    prefix,
    valueColor,
    privacyMode,
    isPlaceholder = false,
}: {
    label: string;
    icon: LucideIcon;
    iconBg: string;
    iconColor: string;
    value?: number;
    prefix?: string;
    valueColor: string;
    subLabel?: string;
    privacyMode?: boolean;
    isPlaceholder?: boolean;
}) {
    return (
        <div className="glass-card panel-body flex flex-col justify-between h-full">
            <div className="flex items-center gap-2.5 mb-3">
                <div className={`w-8 h-8 rounded-lg ${iconBg} flex items-center justify-center flex-shrink-0`}>
                    <Icon className={`${iconColor} size-3.5`} aria-hidden />
                </div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider leading-tight">{label}</span>
            </div>
            {isPlaceholder ? (
                <div className="flex-1 flex flex-col justify-center">
                    <div className="text-sm text-disabled font-medium">Coming soon</div>
                </div>
            ) : !privacyMode ? (
                <div className="flex-1 flex flex-col justify-center">
                    <div className={`text-2xl font-bold ${valueColor} leading-tight`}>
                        {value !== undefined
                            ? <AnimatedNumber value={Math.abs(value)} prefix={prefix} formatOptions={{ maximumFractionDigits: 0 }} />
                            : '—'}
                    </div>
                </div>
            ) : null}
        </div>
    );
});
PnLCard.displayName = 'PnLCard';

// ============================================================================
// Row 1 — Main Chart Cards (Current Value, NAV, Drawdown)
// ============================================================================

export const MainChartCards = memo(function MainChartCards({
    totalCurrentValue,
    totalInvested,
    costBasis,
    currentNAV,
    currentDD,
    dashboardHistory,
    chartData,
    privacyMode = false,
    fourthCard,
}: ChartCardsProps) {
  const history = chartData || dashboardHistory || [];

  return (
      <SummaryGrid privacyMode={privacyMode}>
        {/* Current Valuation Card */}
        {!privacyMode && (
          <ViewportCard className="h-full">
          <div className="glass-card @container relative p-2.5 md:p-4 flex flex-col justify-between h-full">
            <RevealContent>
              <div className="flex items-center gap-1.5 mb-1 md:gap-2 md:mb-3">
                  <div className="size-6 md:size-8 shrink-0 rounded-lg bg-gradient-to-br from-brand-highlight/20 to-brand-highlight/5 flex items-center justify-center">
                      <BadgeIndianRupee className="text-brand-highlight-text size-3.5" aria-hidden />
                  </div>
                  <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Current Value</span>
              </div>
              <motion.h2 variants={cardContentVariants} className="text-2xl max-md:wrap-anywhere md:text-[30px] font-bold tabular-nums leading-tight text-brand-highlight-text mb-1 z-10 relative">
                  <AnimatedNumber value={totalCurrentValue} prefix="₹" formatOptions={{ maximumFractionDigits: 0 }} />
              </motion.h2>
              <div className="flex items-center gap-1.5 text-xs text-dim z-10 relative font-medium flex-wrap">
                  <span>Invested:</span>
                  <span className="text-muted-foreground font-semibold">
                      ₹<AnimatedNumber value={totalInvested} formatOptions={{ maximumFractionDigits: 0 }} />
                  </span>
                  {costBasis !== undefined && Math.abs(costBasis - totalInvested) > 1 && (
                    <span
                      className="text-[10px] text-dim cursor-help"
                      title={`Cost basis of current holdings: ₹${Math.round(costBasis).toLocaleString('en-IN')}`}
                    >
                      (Cost: ₹<AnimatedNumber value={costBasis} formatOptions={{ maximumFractionDigits: 0 }} />)
                    </span>
                  )}
              </div>
            </RevealContent>
            <SvgSparkline data={history} dataKey="totalEquity" color="var(--accent-violet)" />
          </div>
          </ViewportCard>
        )}

        {/* Current NAV Card */}
        <ViewportCard className="h-full">
        <div className="glass-card @container relative p-2.5 md:p-4 flex flex-col justify-between h-full">
           <RevealContent>
            <div className="flex items-center gap-1.5 mb-1 md:gap-2 md:mb-3">
                <div className="size-6 md:size-8 shrink-0 rounded-lg bg-gradient-to-br from-chart-10/20 to-chart-10/5 flex items-center justify-center">
                    <ChartColumn className="text-chart-10-text size-3.5" aria-hidden />
                </div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Current NAV</span>
            </div>
            <motion.div variants={cardContentVariants} className="text-xl md:text-[30px] max-md:wrap-anywhere font-bold tabular-nums leading-tight text-chart-10-text z-10 relative">
                <AnimatedNumber value={currentNAV} decimals={2} />
            </motion.div>
           </RevealContent>
           <SvgSparkline data={history} dataKey="portfolioNAV" color="var(--chart-10-text)" />
        </div>
        </ViewportCard>

        {/* Current Drawdown Card */}
        <ViewportCard className="h-full">
        <div className="glass-card @container relative p-2.5 md:p-4 flex flex-col justify-between h-full">
          <RevealContent>
            <div className="flex items-center gap-1.5 mb-1 md:gap-2 md:mb-3">
                <div className="size-6 md:size-8 shrink-0 rounded-lg bg-gradient-to-br from-negative/20 to-negative/5 flex items-center justify-center">
                    <ChartLine className="text-negative-text size-3.5" aria-hidden />
                </div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Current DD</span>
            </div>
            <motion.div variants={cardContentVariants} className={`text-xl md:text-[30px] max-md:wrap-anywhere font-bold tabular-nums leading-tight ${currentDD < 0 ? 'text-loss' : 'text-gain'} z-10 relative`}>
                <AnimatedNumber value={Math.abs(currentDD)} prefix={currentDD >= 0 ? '+' : '-'} suffix="%" decimals={2} />
            </motion.div>
          </RevealContent>
          <SvgSparkline data={history} dataKey="drawdown" color="var(--destructive)" />
        </div>
        </ViewportCard>

        {fourthCard && <ViewportCard className="h-full">{fourthCard}</ViewportCard>}
      </SummaryGrid>
  );
});

// ============================================================================
// Row 2 — P/L Breakdown (5 cards spanning full width)
// Realized + Unrealized − Charges − Tax + Dividends = Net P/L
// ============================================================================

export const PnLRow = memo(function PnLRow({
    realizedPnL,
    unrealizedPnL,
    totalCharges,
    totalTax,
    dividends = 0,
    privacyMode = false,
}: PnLRowProps) {
    const netPnL = realizedPnL + unrealizedPnL - totalCharges - totalTax + dividends;
    const totalCosts = totalCharges + totalTax;
    const isNetPositive = netPnL >= 0;

    return (
        <div className="panel-grid grid-cols-2 md:grid-cols-5 h-full">
            {/* Realized P/L */}
            <PnLCard
                label="Realized P/L"
                icon={realizedPnL >= 0 ? TrendingUp : TrendingDown}
                iconBg={realizedPnL >= 0 ? 'bg-gradient-to-br from-success/20 to-success/5' : 'bg-gradient-to-br from-destructive/20 to-destructive/5'}
                iconColor={realizedPnL >= 0 ? 'text-gain' : 'text-loss'}
                value={realizedPnL}
                prefix={realizedPnL >= 0 ? '₹' : '-₹'}
                valueColor={realizedPnL >= 0 ? 'text-gain' : 'text-loss'}
                privacyMode={privacyMode}
            />

            {/* Unrealized P/L */}
            <PnLCard
                label="Unrealized P/L"
                icon={unrealizedPnL >= 0 ? TrendingUp : TrendingDown}
                iconBg={unrealizedPnL >= 0 ? 'bg-gradient-to-br from-success/20 to-success/5' : 'bg-gradient-to-br from-destructive/20 to-destructive/5'}
                iconColor={unrealizedPnL >= 0 ? 'text-gain' : 'text-loss'}
                value={unrealizedPnL}
                prefix={unrealizedPnL >= 0 ? '₹' : '-₹'}
                valueColor={unrealizedPnL >= 0 ? 'text-gain' : 'text-loss'}
                privacyMode={privacyMode}
            />

            {/* Charges & Tax */}
            <PnLCard
                label="Charges & Tax"
                icon={Receipt}
                iconBg="bg-gradient-to-br from-caution/20 to-caution/5"
                iconColor="text-caution-text"
                value={totalCosts}
                prefix="-₹"
                valueColor="text-caution-text"
                privacyMode={privacyMode}
            />

            {/* Dividends — Coming Soon */}
            <PnLCard
                label="Dividends"
                icon={HandCoins}
                iconBg="bg-gradient-to-br from-chart-6/20 to-chart-6/5"
                iconColor="text-chart-6"
                valueColor="text-chart-6-text"
                isPlaceholder={true}
                privacyMode={privacyMode}
            />

            {/* Net P/L */}
            {!privacyMode && (
            <div className="glass-card panel-body flex flex-col justify-between h-full border border-border relative overflow-hidden">
                {/* Subtle highlight ring */}
                <div className={`absolute inset-0 rounded-xl pointer-events-none ${isNetPositive ? 'ring-1 ring-success/20' : 'ring-1 ring-destructive/20'}`} />
                <div className="flex items-center gap-2.5 mb-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isNetPositive ? 'bg-gradient-to-br from-success/20 to-success/5' : 'bg-gradient-to-br from-destructive/20 to-destructive/5'}`}>
                        <Equal className={`size-3.5 ${isNetPositive ? 'text-gain' : 'text-loss'}`} aria-hidden />
                    </div>
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider leading-tight">Net P/L</span>
                </div>
                <div className="flex-1 flex flex-col justify-center">
                    <div className={`text-2xl font-bold leading-tight ${isNetPositive ? 'text-gain' : 'text-loss'}`}>
                        <AnimatedNumber
                            value={Math.abs(netPnL)}
                            prefix={isNetPositive ? '₹' : '-₹'}
                            formatOptions={{ maximumFractionDigits: 0 }}
                        />
                    </div>
                </div>
            </div>
            )}
        </div>
    );
});

// ============================================================================
// Row 3 — XIRR Card
// ============================================================================

export const XirrCard = memo(function XirrCard({ xirrValue, totalCharges = 0, totalTax = 0, totalInvested = 0 }: XirrCardProps) {
  const isXirrPositive = xirrValue >= 0;
  const chargeDragPct = totalInvested > 0 ? ((totalCharges + totalTax) / totalInvested) * 100 : 0;
  const postChargesXirr = xirrValue - chargeDragPct;
  const hasCharges = chargeDragPct > 0;

  return (
        <div className="glass-card panel-body flex flex-col h-full">
            <div className="flex items-center gap-3 mb-2">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                isXirrPositive
                    ? 'bg-gradient-to-br from-chart-9/20 to-chart-9/5'
                    : 'bg-gradient-to-br from-destructive/20 to-destructive/5'
                }`}>
                    <Target className={`size-[18px] ${isXirrPositive ? 'text-chart-9-text' : 'text-loss'}`} aria-hidden />
                </div>
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">XIRR</span>
            </div>

            <div className="flex-1 flex flex-col justify-center">
                <h2 className={`text-2xl sm:text-4xl font-bold ${isXirrPositive ? 'text-chart-9-text' : 'text-loss'}`}>
                    <AnimatedNumber value={xirrValue} suffix="%" decimals={2} />
                </h2>
                {hasCharges && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="text-[10px] text-dim font-medium">Post charges</span>
                    <span className={`text-xs font-semibold ${postChargesXirr >= 0 ? 'text-chart-9-text/60' : 'text-loss/80'}`}>
                      <AnimatedNumber value={postChargesXirr} suffix="%" decimals={2} />
                    </span>
                  </div>
                )}
            </div>
        </div>
  );
});

// ============================================================================
// Row 3 — CAGR Card
// ============================================================================

export const CagrCard = memo(function CagrCard({
  cagrValue,
  totalCharges = 0,
  totalTax = 0,
  totalInvested = 0,
}: CagrCardProps) {
  const isCagrPositive = (cagrValue ?? 0) >= 0;
  const chargeDragPct = totalInvested > 0 ? ((totalCharges + totalTax) / totalInvested) * 100 : 0;
  const postChargesCagr = cagrValue != null ? cagrValue - chargeDragPct : null;
  const hasCharges = chargeDragPct > 0 && cagrValue != null;

  return (
        <div className="glass-card panel-body flex flex-col h-full">
            <div className="flex items-center gap-3 mb-2">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                isCagrPositive
                    ? 'bg-gradient-to-br from-brand-highlight/20 to-brand-highlight/5'
                    : 'bg-gradient-to-br from-destructive/20 to-destructive/5'
                }`}>
                    <ChartLine className={`size-[18px] ${isCagrPositive ? 'text-brand-highlight-text' : 'text-loss'}`} aria-hidden />
                </div>
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">CAGR</span>
            </div>

            <div className="flex-1 flex flex-col justify-center">
                <h2 className={`text-2xl sm:text-4xl font-bold ${isCagrPositive ? 'text-brand-highlight-text' : 'text-loss'}`}>
                    {cagrValue != null ? (
                        <AnimatedNumber value={cagrValue} suffix="%" decimals={2} />
                    ) : (
                        <span className="text-disabled">—</span>
                    )}
                </h2>
                {hasCharges && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="text-[10px] text-dim font-medium">Post charges</span>
                    <span className={`text-xs font-semibold ${(postChargesCagr ?? 0) >= 0 ? 'text-brand-highlight-text/60' : 'text-loss/80'}`}>
                      <AnimatedNumber value={postChargesCagr!} suffix="%" decimals={2} />
                    </span>
                  </div>
                )}
            </div>
        </div>
  );
});

// ============================================================================
// Row 3 — Alpha Card (Benchmark comparisons with center-aligned bar indicators)
// ============================================================================

export const AlphaCard = memo(function AlphaCard({
    cagrValue,
    niftyCagr = null,
    nifty500M50Cagr = null,
    niftyMidcapCagr = null,
    niftySmallcapCagr = null
}: AlphaCardProps) {
    const benchmarks = [
        { label: 'Nifty 50', val: niftyCagr },
        { label: 'n500m50', val: nifty500M50Cagr },
        { label: 'Midcap 100', val: niftyMidcapCagr },
        { label: 'Smallcap 250', val: niftySmallcapCagr },
    ];

    const maxRange = 30; // Caps alpha visual width at ±30%

    return (
        <div className="glass-card panel-body flex flex-col h-full">
            <div className="flex items-center gap-2.5 mb-2.5 flex-shrink-0">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center flex-shrink-0">
                    <Scale className="text-brand-secondary-text size-3.5" aria-hidden />
                </div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider leading-tight">Index Alpha</span>
            </div>

            <div className="flex-1 flex flex-col justify-center gap-2 min-h-[90px]">
                {benchmarks.map(({ label, val }) => {
                    if (val === null || cagrValue === null) return null;
                    const alpha = cagrValue - val;
                    const isPositive = alpha >= 0;
                    const pct = Math.min(Math.abs(alpha) / maxRange, 1) * 50;

                    return (
                        <div key={label} className="flex flex-col gap-0.5">
                            <div className="flex justify-between items-center text-[9px] font-semibold">
                                <span className="text-muted-foreground">{label}</span>
                                <span className={isPositive ? 'text-gain' : 'text-negative-text font-mono'}>
                                    {isPositive ? '+' : ''}{alpha.toFixed(2)}%
                                </span>
                            </div>
                            <div className="h-1 bg-popover/40 rounded-full relative overflow-hidden flex items-center">
                                {/* Center marker line */}
                                <div className="absolute left-1/2 w-[1px] h-full bg-line/50 z-10" />
                                {/* Alpha bar */}
                                <div
                                    className="absolute h-full rounded-full overflow-hidden"
                                    style={{
                                        left: isPositive ? '50%' : `${50 - pct}%`,
                                        width: `${pct}%`,
                                    }}
                                >
                                    <AnimatedBar
                                        targetWidth={100}
                                        duration={1000}
                                        delay={300}
                                        origin={isPositive ? 'left' : 'right'}
                                        className={`h-full w-full ${
                                            isPositive
                                                ? 'bg-gradient-to-r from-success to-gain'
                                                : 'bg-gradient-to-l from-negative to-negative-text'
                                        }`}
                                    />
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});

// ============================================================================
// Combined Card: P/L Summary (single card, all items stacked)
// ============================================================================

export const PnLSummaryCard = memo(function PnLSummaryCard({
    realizedPnL,
    unrealizedPnL,
    totalCharges,
    totalTax,
    dividends = 0,
    privacyMode = false,
}: PnLRowProps) {
    const netPnL = realizedPnL + unrealizedPnL - totalCharges - totalTax + dividends;
    const totalCosts = totalCharges + totalTax;
    const isNetPositive = netPnL >= 0;

    const rows: { label: string; icon: LucideIcon; iconColor: string; value: number | null; prefix?: string; valueColor: string }[] = [
        {
            label: 'Realized',
            icon: realizedPnL >= 0 ? TrendingUp : TrendingDown,
            iconColor: realizedPnL >= 0 ? 'text-gain' : 'text-loss',
            value: realizedPnL,
            prefix: realizedPnL >= 0 ? '₹' : '-₹',
            valueColor: realizedPnL >= 0 ? 'text-gain' : 'text-loss',
        },
        {
            label: 'Unrealized',
            icon: unrealizedPnL >= 0 ? TrendingUp : TrendingDown,
            iconColor: unrealizedPnL >= 0 ? 'text-gain' : 'text-loss',
            value: unrealizedPnL,
            prefix: unrealizedPnL >= 0 ? '₹' : '-₹',
            valueColor: unrealizedPnL >= 0 ? 'text-gain' : 'text-loss',
        },
        {
            label: 'Charges & Tax',
            icon: Receipt,
            iconColor: 'text-caution-text',
            value: totalCosts,
            prefix: '-₹',
            valueColor: 'text-caution-text',
        },
        {
            label: 'Dividends',
            icon: HandCoins,
            iconColor: 'text-chart-6',
            value: dividends,
            prefix: '₹',
            valueColor: 'text-chart-6-text',
        },
    ];

    if (privacyMode) return null;

    return (
        <div className="glass-card p-3 sm:p-4 flex flex-col h-full">
            {/* Header */}
            <div className="flex items-center gap-2 mb-2 flex-shrink-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    isNetPositive
                        ? 'bg-gradient-to-br from-success/20 to-success/5'
                        : 'bg-gradient-to-br from-destructive/20 to-destructive/5'
                }`}>
                    {isNetPositive ? (
                        <TrendingUp className="size-3.5 text-gain" aria-hidden />
                    ) : (
                        <TrendingDown className="size-3.5 text-loss" aria-hidden />
                    )}
                </div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">P/L Summary</span>
            </div>

            {/* Line items */}
            <div className="flex-1 flex flex-col justify-center gap-2.5">
                {rows.map(({ label, icon: Icon, iconColor, value, prefix, valueColor }) => (
                    <div key={label} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Icon className={`${iconColor} size-3.5`} aria-hidden />
                            <span className="text-sm text-muted-foreground font-medium">{label}</span>
                        </div>
                        {value === null ? (
                            <span className="text-sm text-disabled font-medium">Coming soon</span>
                        ) : (
                            <span className={`text-sm sm:text-[15px] font-bold tabular-nums ${valueColor}`}>
                                <AnimatedNumber value={Math.abs(value)} prefix={prefix} formatOptions={{ maximumFractionDigits: 0 }} />
                            </span>
                        )}
                    </div>
                ))}
            </div>

            {/* Net P/L divider row */}
            <div className="border-t border-line/50 mt-2.5 pt-2.5 flex items-center justify-between flex-shrink-0">
                <div className="flex items-center gap-2">
                    <Equal className={`size-3.5 ${isNetPositive ? 'text-gain' : 'text-loss'}`} aria-hidden />
                    <span className="text-sm font-bold text-subtle uppercase tracking-wide">Net P/L</span>
                </div>
                <span className={`text-lg sm:text-2xl font-bold tabular-nums ${isNetPositive ? 'text-gain' : 'text-loss'}`}>
                    <AnimatedNumber
                        value={Math.abs(netPnL)}
                        prefix={isNetPositive ? '₹' : '-₹'}
                        formatOptions={{ maximumFractionDigits: 0 }}
                    />
                </span>
            </div>
        </div>
    );
});

// ============================================================================
// Combined Card: Metrics (XIRR + CAGR top, Index Alpha bottom)
// ============================================================================

export const MetricsComboCard = memo(function MetricsComboCard({
    xirrValue,
    cagrValue,
    totalCharges,
    totalTax,
    totalInvested,
    totalDividends = 0,
    niftyCagr,
    nifty500M50Cagr,
    niftyMidcapCagr,
    niftySmallcapCagr,
}: MetricsComboCardProps) {
    const isXirrPositive = xirrValue >= 0;
    const isCagrPositive = (cagrValue ?? 0) >= 0;
    const chargeDragPct = totalInvested > 0 ? ((totalCharges + totalTax) / totalInvested) * 100 : 0;
    const dividendYieldPct = totalInvested > 0 ? (totalDividends / totalInvested) * 100 : 0;
    // post-charges & dividends: subtract charge drag, add dividend yield
    const postNetXirr = xirrValue - chargeDragPct + dividendYieldPct;
    const postNetCagr = cagrValue != null ? cagrValue - chargeDragPct + dividendYieldPct : null;
    const hasAdjustment = chargeDragPct > 0 || dividendYieldPct > 0;
    const postLabel = totalDividends > 0 ? 'Post charges & dividends' : 'Post charges';

    const benchmarks = [
        { label: 'Nifty 50',     val: niftyCagr },
        { label: 'N500M50',      val: nifty500M50Cagr },
        { label: 'Midcap 100',   val: niftyMidcapCagr },
        { label: 'Smallcap 250', val: niftySmallcapCagr },
    ];
    const maxRange = 30;

    return (
        <div className="glass-card p-3 sm:p-4 flex flex-col h-full">
            {/* Top half: XIRR + CAGR side by side */}
            <div className="flex gap-2 sm:gap-3 flex-shrink-0">
                {/* XIRR */}
                <div className="flex-1 flex flex-col">
                    <div className="flex items-center gap-2 mb-1.5">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            isXirrPositive
                                ? 'bg-gradient-to-br from-chart-9/20 to-chart-9/5'
                                : 'bg-gradient-to-br from-destructive/20 to-destructive/5'
                        }`}>
                            <Target className={`size-3.5 ${isXirrPositive ? 'text-chart-9-text' : 'text-loss'}`} aria-hidden />
                        </div>
                        <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">XIRR</span>
                    </div>
                    <div className={`text-xl sm:text-[28px] font-bold tabular-nums leading-none ${isXirrPositive ? 'text-chart-9-text' : 'text-loss'}`}>
                        <AnimatedNumber value={xirrValue} suffix="%" decimals={2} />
                    </div>
                    {hasAdjustment && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                            <span className="text-[11px] text-dim">{postLabel}</span>
                            <span className={`text-[11px] font-semibold tabular-nums ${postNetXirr >= 0 ? 'text-chart-9-text/70' : 'text-loss/80'}`}>
                                <AnimatedNumber value={postNetXirr} suffix="%" decimals={2} />
                            </span>
                        </div>
                    )}
                </div>

                {/* Vertical divider */}
                <div className="w-px bg-line/40 self-stretch" />

                {/* CAGR */}
                <div className="flex-1 flex flex-col">
                    <div className="flex items-center gap-2 mb-1.5">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            isCagrPositive
                                ? 'bg-gradient-to-br from-brand-highlight/20 to-brand-highlight/5'
                                : 'bg-gradient-to-br from-destructive/20 to-destructive/5'
                        }`}>
                            <ChartLine className={`size-3.5 ${isCagrPositive ? 'text-brand-highlight-text' : 'text-loss'}`} aria-hidden />
                        </div>
                        <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">CAGR</span>
                    </div>
                    <div className={`text-xl sm:text-[28px] font-bold tabular-nums leading-none ${isCagrPositive ? 'text-brand-highlight-text' : 'text-loss'}`}>
                        {cagrValue != null ? (
                            <AnimatedNumber value={cagrValue} suffix="%" decimals={2} />
                        ) : (
                            <span className="text-disabled">—</span>
                        )}
                    </div>
                    {hasAdjustment && postNetCagr != null && (
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                            <span className="text-[11px] text-dim">{postLabel}</span>
                            <span className={`text-[11px] font-semibold tabular-nums ${postNetCagr >= 0 ? 'text-brand-highlight-text/70' : 'text-loss/80'}`}>
                                <AnimatedNumber value={postNetCagr} suffix="%" decimals={2} />
                            </span>
                        </div>
                    )}
                </div>
            </div>

            {/* Horizontal divider */}
            <div className="h-px bg-line/30 my-2.5 flex-shrink-0" />

            {/* Bottom: Strategy Alpha */}
            <div className="flex items-center gap-2 mb-2 flex-shrink-0">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-secondary/20 to-brand-secondary/5 flex items-center justify-center">
                    <Scale className="text-brand-secondary-text size-3.5" aria-hidden />
                </div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Strategy Alpha</span>
            </div>
            <div className="flex-1 flex flex-col justify-center gap-1.5">
                {benchmarks.map(({ label, val }) => {
                    if (val === null || cagrValue === null) return null;
                    const alpha = cagrValue - val;
                    const isPositive = alpha >= 0;
                    const pct = Math.min(Math.abs(alpha) / maxRange, 1) * 50;
                    return (
                        <div key={label} className="flex flex-col gap-0.5">
                            <div className="flex justify-between items-center">
                                <span className="text-[11px] font-semibold text-muted-foreground">{label}</span>
                                <span className={`text-[11px] font-bold tabular-nums ${isPositive ? 'text-gain' : 'text-negative-text'}`}>
                                    {isPositive ? '+' : ''}{alpha.toFixed(2)}%
                                </span>
                            </div>
                            <div className="h-2 bg-popover/60 rounded-full relative overflow-hidden">
                                <div className="absolute left-1/2 w-px h-full bg-disabled/60 z-10" />
                                <div
                                    className={`absolute h-full ${isPositive ? '' : 'flex justify-end'}`}
                                    style={{
                                        left: isPositive ? '50%' : `${50 - pct}%`,
                                        width: `${pct}%`,
                                    }}
                                >
                                    <AnimatedBar
                                        targetWidth={100}
                                        duration={1000}
                                        delay={300}
                                        origin={isPositive ? 'left' : 'right'}
                                        className={`h-full rounded-full ${
                                            isPositive
                                                ? 'bg-gradient-to-r from-success-strong to-gain'
                                                : 'bg-gradient-to-l from-negative-strong to-negative-text'
                                        }`}
                                    />
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});

// Deprecated
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function SummaryCards(props: any) {
    return null; 
}
