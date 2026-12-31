'use client';

import React from 'react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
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
  const handleIntervalChange = (
    event: React.MouseEvent<HTMLElement>,
    newInterval: ChartInterval | null,
  ) => {
    if (newInterval !== null && newInterval !== interval) {
      onIntervalChange(newInterval);
    }
  };

  const handlePeriodChange = (
    event: React.MouseEvent<HTMLElement>,
    newPeriod: ChartPeriod | null,
  ) => {
    onPeriodChange(newPeriod);
  };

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
            exclusive
            size="small"
            onChange={handleIntervalChange}
            aria-label="chart interval"
          >
            <SegmentedOption value="5minute" aria-label="5 minutes">5m</SegmentedOption>
            <SegmentedOption value="day" aria-label="day">D</SegmentedOption>
            <SegmentedOption value="week" aria-label="week">W</SegmentedOption>
            <SegmentedOption value="month" aria-label="month">M</SegmentedOption>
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
        <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto scroll-fade-x scroll-fade-[12px] max-w-full">
          <SegmentedControl
            value={period}
            exclusive
            size="small"
            onChange={handlePeriodChange}
            aria-label="chart period"
          >
            {(VALID_PERIODS_BY_INTERVAL[interval] || VALID_PERIODS_BY_INTERVAL.day).map(p => (
              <SegmentedOption key={p} value={p} aria-label={p}>
                {p}
              </SegmentedOption>
            ))}
          </SegmentedControl>

          {onToggleLogScale && (
            <button
              type="button"
              onClick={onToggleLogScale}
              className={`h-[var(--compact-height)] px-2.5 rounded-[var(--radius-control)] text-[11px] font-mono font-semibold border transition-all cursor-pointer select-none shrink-0 ${
                isLogScale
                  ? 'text-ring border-ring/40 shadow-sm'
                  : 'bg-glass-fill text-muted-foreground border-border hover:text-foreground hover:bg-glass-hover'
              }`}
              style={isLogScale ? { background: 'var(--selection-fill)' } : undefined}
              title={isLogScale ? 'Logarithmic scale active (Click to switch to Linear)' : 'Linear scale active (Click to switch to Logarithmic)'}
            >
              LOG
            </button>
          )}
        </div>
      </div>

      {/* Center: OHLC, Change, Volume on smaller screens */}
      {candleStats && (
        <div className="flex lg:hidden items-center justify-start overflow-x-auto scroll-fade-x scroll-fade-[12px] max-w-full px-1 py-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {renderCandleStats()}
        </div>
      )}
    </div>
  );
}
