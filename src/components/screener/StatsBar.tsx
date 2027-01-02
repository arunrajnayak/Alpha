'use client';

import CountBadge from '@/components/ui/CountBadge';
import { capCategories } from './marketCap';
import FinancialValue from '@/components/ui/FinancialValue';
import { memo } from 'react';
import { SegmentedControl, SegmentedOption } from '@/components/ui/SegmentedControl';
import type { ScreenerStats } from '@/app/actions/screener';

interface StatsBarProps {
  stats: ScreenerStats;
  activeTab: 'all' | 'prefiltered' | 'portfolio';
  pendingTab?: 'prefiltered' | 'portfolio' | null;
  onTabChange: (tab: 'prefiltered' | 'portfolio') => void;
  hidePortfolio: boolean;
  onHidePortfolioChange: (val: boolean) => void;
  signalFilter: 'hold' | 'warning' | 'exit' | null;
  onSignalFilterChange: (val: 'hold' | 'warning' | 'exit' | null) => void;
}

export default memo(function StatsBar({
  stats,
  activeTab,
  pendingTab,
  onTabChange,
  hidePortfolio,
  onHidePortfolioChange,
  signalFilter,
  onSignalFilterChange,
}: StatsBarProps) {
  const { total, portfolioCount, rankBuckets, mcapBreakdown } = stats;
  const totalMcap = mcapBreakdown.large + mcapBreakdown.mid + mcapBreakdown.small + mcapBreakdown.micro + (mcapBreakdown.nano || 0);

  const tabs = [
    { key: 'prefiltered' as const, label: 'All Ranked', count: total },
    { key: 'portfolio' as const,   label: 'Portfolio',  count: portfolioCount },
  ];

  const handleStatClick = (type: 'hold' | 'warning' | 'exit') => {
    if (signalFilter === type) {
      onSignalFilterChange(null);
    } else {
      onSignalFilterChange(type);
    }
  };

  return (
    <div className="compact-controls flex flex-col md:flex-row md:flex-wrap items-start md:items-center justify-between gap-1 md:gap-3 w-full md:min-h-12">
      <SegmentedControl
        size="small"
        exclusive
        value={activeTab}
        aria-label="Ranked stocks"
        className="w-full md:w-auto"
        onChange={(_, next) => { if (next) onTabChange(next); }}
      >
        {tabs.map(tab => (
          <SegmentedOption key={tab.key} value={tab.key} className="flex-1 md:flex-none">
            {tab.label}
            <CountBadge pending={pendingTab === tab.key}>{tab.count}</CountBadge>
          </SegmentedOption>
        ))}
      </SegmentedControl>

      {/* Both panels share a grid cell so the toolbar keeps the same height and wrap point. */}
      <div className="grid w-full md:w-auto items-center md:justify-items-end text-[11px]">
        {/* Pre-filtered switch: Hide Portfolio */}
        {activeTab === 'prefiltered' && (
          <label className="col-start-1 row-start-1 flex items-center gap-2 cursor-pointer max-md:min-h-11 select-none text-[11px] text-muted-foreground hover:text-foreground transition-colors py-1">
            <input
              type="checkbox"
              checked={hidePortfolio}
              onChange={(e) => onHidePortfolioChange(e.target.checked)}
              className="sr-only peer"
            />
            <div className="relative w-8 h-4 bg-muted rounded-full peer peer-checked:after:translate-x-4 peer-checked:after:bg-gain after:content-[''] after:absolute after:top-[1px] after:start-[1px] after:bg-dim after:rounded-full after:h-3 after:w-3 after:transition-transform after:duration-200 peer-checked:bg-success/20 border border-border peer-checked:border-success/30 transition-colors"></div>
            <span>Hide Portfolio Stocks</span>
          </label>
        )}

        <div
          inert={activeTab !== 'portfolio'}
          className={`col-start-1 row-start-1 flex w-full md:w-auto max-w-full items-stretch gap-4 ${activeTab === 'portfolio' ? '' : 'invisible'}`}
        >
          {!stats.eligibilityUnknown && (
            <div className="flex w-full md:w-auto items-center gap-1 sm:gap-2 bg-muted/30 border border-border-subtle rounded-lg p-0.5 md:p-1">
              <StatPill
                label="HOLD"
                value={rankBuckets.hold}
                color="text-gain"
                isActive={signalFilter === 'hold'}
                onClick={() => handleStatClick('hold')}
              />
              <StatPill
                label="WARN"
                value={rankBuckets.warning}
                color="text-notice-text"
                isActive={signalFilter === 'warning'}
                onClick={() => handleStatClick('warning')}
              />
              <StatPill
                label="EXIT"
                value={rankBuckets.exit}
                color="text-loss"
                isActive={signalFilter === 'exit'}
                onClick={() => handleStatClick('exit')}
              />
            </div>
          )}

          {/* Market cap breakdown */}
          <div className="hidden md:flex items-center gap-3 lg:gap-4 bg-muted/30 border border-border-subtle rounded-lg px-3 lg:px-4 py-2">
            {capCategories.map(({ key, label, color }) => (
              <McapPill key={key} label={label} value={mcapBreakdown[key] ?? 0} total={totalMcap} color={color} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

function StatPill({
  label,
  value,
  color,
  isActive,
  onClick,
}: {
  label: string;
  value: number;
  color: string;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={isActive}
      className={`flex flex-1 md:flex-none md:flex-col items-center justify-center gap-2 md:gap-0.5 px-1 md:px-3 py-1 rounded-md transition-all cursor-pointer border border-transparent select-none outline-none ${
        isActive
          ? 'bg-accent/60 border-border shadow-inner scale-[1.03]'
          : 'hover:bg-muted/60 hover:border-border-subtle'
      }`}
    >
      <span className="text-muted-foreground text-[10px] md:text-[9px] font-medium uppercase tracking-wider">{label}</span>
      <span className={`text-base font-bold tabular-nums leading-none ${color}`}><FinancialValue value={value} /></span>
    </button>
  );
}

function McapPill({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-muted-foreground text-[9px] font-medium uppercase tracking-wider">{label}</span>
      <span className={`text-base font-bold tabular-nums leading-none ${color}`}>{pct}%</span>
    </div>
  );
}
