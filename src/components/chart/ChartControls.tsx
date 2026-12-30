'use client';

import React from 'react';
import { SegmentedControl, ToggleButton } from '@/components/ui/SegmentedControl';
import { ChartInterval, ChartPeriod, CandleBarStats, formatVolume, VALID_PERIODS_BY_INTERVAL } from '@/lib/chart-types';

interface Props {
  interval: ChartInterval;
  period?: ChartPeriod | null;
  onIntervalChange: (i: ChartInterval) => void;
  onPeriodChange: (p: ChartPeriod | null) => void;
  loading?: boolean;
  isLogScale?: boolean;
  onToggleLogScale?: () => void;
  candleStats?: CandleBarStats | null;
}

export default function ChartControls({
  interval,
  period = null,
  onIntervalChange,
  onPeriodChange,
  loading,
  isLogScale = false,
  onToggleLogScale,
  candleStats,
}: Props) {

  const change = candleStats ? candleStats.close - candleStats.open : 0;
  const changePct = candleStats && candleStats.open > 0 ? (change / candleStats.open) * 100 : 0;
  const isBullish = candleStats ? candleStats.close >= candleStats.open : true;
  const candleColor = isBullish ? 'var(--success)' : '#f23645';

  const renderCandleStats = () => {
    if (!candleStats) return null;
    return (
      <div className="flex items-center gap-2.5 sm:gap-3 text-xs font-mono select-none flex-wrap">
        <span className="text-muted-foreground">
          O <span style={{ color: candleColor }}>{candleStats.open.toFixed(2)}</span>
        </span>
        <span className="text-muted-foreground font-bold">
          H <span style={{ color: candleColor }} className="font-bold">{candleStats.high.toFixed(2)}</span>
        </span>
        <span className="text-muted-foreground font-bold">
          L <span style={{ color: candleColor }} className="font-bold">{candleStats.low.toFixed(2)}</span>
        </span>
        <span className="text-muted-foreground">
          C <span style={{ color: candleColor }}>{candleStats.close.toFixed(2)}</span>
        </span>
        <span style={{ color: candleColor }} className="font-semibold">
          ({change >= 0 ? '+' : ''}{changePct.toFixed(2)}%)
        </span>
        {typeof candleStats.volume === 'number' && candleStats.volume > 0 && (
          <span className="text-muted-foreground">
            Vol <span style={{ color: candleColor }}>{formatVolume(candleStats.volume)}</span>
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-1.5 py-1 w-full shrink-0">
      <div className="flex items-center justify-between gap-2.5 flex-wrap sm:flex-nowrap">
        {/* Left: Timeframe / Interval Toggles */}
        <div className="flex items-center gap-2 shrink-0">
          <SegmentedControl
            value={interval}
            onValueChange={onIntervalChange}
            aria-label="chart interval"
            size="small" className="chart-range"
          >
            <ToggleButton value="5minute" aria-label="5 minutes">5m</ToggleButton>
            <ToggleButton value="day" aria-label="day">D</ToggleButton>
            <ToggleButton value="week" aria-label="week">W</ToggleButton>
            <ToggleButton value="month" aria-label="month">M</ToggleButton>
          </SegmentedControl>

          {loading && (
            <div className="flex items-center justify-center pl-1" title="Fetching candles...">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary-text opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-primary"></span>
              </span>
            </div>
          )}
        </div>

        {/* Center: OHLC, Change, Volume (in place of DMA labels) */}
        {candleStats && (
          <div className="hidden lg:flex items-center justify-center px-2">
            {renderCandleStats()}
          </div>
        )}

        {/* Right: Period Toggles & Log Scale */}
        <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto max-w-full">
          <SegmentedControl
            value={period}
            onValueChange={onPeriodChange} onClear={() => onPeriodChange(null)}
            aria-label="chart period"
            size="small" className="chart-range"
          >
            {(VALID_PERIODS_BY_INTERVAL[interval] || VALID_PERIODS_BY_INTERVAL.day).map(p => (
              <ToggleButton key={p} value={p} aria-label={p}>
                {p}
              </ToggleButton>
            ))}
          </SegmentedControl>

          {onToggleLogScale && (
            <button
              type="button"
              onClick={onToggleLogScale}
              className={`h-8 px-2.5 rounded-full text-[11px] font-mono font-semibold border transition-all cursor-pointer select-none shrink-0 ${
                isLogScale
                  ? 'bg-chart-7/20 text-chart-7-light border-chart-7/50 shadow-sm shadow-chart-7/25'
                  : 'bg-card-alt/60 text-muted-foreground border-border hover:text-foreground hover:bg-glass-fill'
              }`}
              aria-pressed={isLogScale} aria-label="Logarithmic scale"
            >
              LOG
            </button>
          )}
        </div>
      </div>

      {/* Center: OHLC, Change, Volume on smaller screens */}
      {candleStats && (
        <div className="flex lg:hidden items-center justify-start overflow-x-auto max-w-full px-1 py-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {renderCandleStats()}
        </div>
      )}
    </div>
  );
}
