'use client';

import type { ScorecardPillar } from '@/lib/stock-details/metrics';

interface MomentumScorecardProps {
  scorecard: ScorecardPillar[];
}

function barColor(score: number): string {
  if (score >= 8) return 'var(--gain)';
  if (score >= 6) return 'var(--chart-6-text)';
  if (score >= 4) return 'var(--warning-text)';
  return 'var(--loss)';
}

export default function MomentumScorecard({ scorecard }: MomentumScorecardProps) {
  const avgScore =
    scorecard.length > 0
      ? scorecard.reduce((sum, p) => sum + p.score, 0) / scorecard.length
      : 0;

  return (
    <div className="glass-card panel-body flex flex-col gap-2 sm:gap-4 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Momentum Scorecard</h2>
        <div className="flex items-baseline gap-0.5 tabular-nums shrink-0">
          <span className="text-xl font-bold leading-none" style={{ color: barColor(avgScore) }}>
            {avgScore.toFixed(1)}
          </span>
          <span className="text-xs font-medium text-dim">/10</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between gap-2 sm:gap-3">
        {scorecard.map(pillar => (
          <div key={pillar.key} className="space-y-1 sm:space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0 sm:gap-2 sm:flex-nowrap min-w-0">
                <span className="text-xs font-semibold text-foreground">{pillar.label}</span>
                <span className="text-[11px] text-dim sm:truncate">{pillar.detail}</span>
              </div>
              <span className="text-xs font-bold tabular-nums text-foreground shrink-0">
                {pillar.score.toFixed(1)}
                <span className="text-dim font-normal">/10</span>
              </span>
            </div>
            <div className="h-1 sm:h-1.5 rounded-full bg-highlight/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${(pillar.score / pillar.maxScore) * 100}%`,
                  backgroundColor: barColor(pillar.score),
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
