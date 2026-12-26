'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTriangleExclamation, faCircleInfo } from '@fortawesome/free-solid-svg-icons';
import type { HealthCheckItem, ScorecardPillar } from '@/lib/stock-details/metrics';

interface MomentumScorecardProps {
  scorecard: ScorecardPillar[];
  checklist: HealthCheckItem[];
}

function barColor(score: number): string {
  if (score >= 8) return 'var(--gain)';
  if (score >= 6) return 'var(--chart-6-text)';
  if (score >= 4) return 'var(--warning-text)';
  return 'var(--loss)';
}

export default function MomentumScorecard({ scorecard, checklist }: MomentumScorecardProps) {
  const avgScore =
    scorecard.length > 0
      ? scorecard.reduce((sum, p) => sum + p.score, 0) / scorecard.length
      : 0;

  // Only surface non-redundant watchouts / risks (positive checks duplicate the 5 pillars)
  const watchouts = checklist.filter(item => item.type === 'con' || item.type === 'info');

  return (
    <div className="glass-card panel-body flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">Momentum Scorecard</h2>
        <div className="flex items-baseline gap-0.5 tabular-nums shrink-0">
          <span className="text-xl font-bold leading-none" style={{ color: barColor(avgScore) }}>
            {avgScore.toFixed(1)}
          </span>
          <span className="text-xs font-medium text-dim">/10</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between gap-3">
        {scorecard.map(pillar => (
          <div key={pillar.key} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-xs font-semibold text-foreground">{pillar.label}</span>
                <span className="text-[11px] text-dim truncate">{pillar.detail}</span>
              </div>
              <span className="text-xs font-bold tabular-nums text-foreground shrink-0">
                {pillar.score.toFixed(1)}
                <span className="text-dim font-normal">/10</span>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-raised overflow-hidden">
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

      {watchouts.length > 0 && (
        <div className="pt-3 border-t border-border-subtle flex flex-wrap gap-2">
          {watchouts.map((item, i) => (
            <div
              key={`${item.title}-${i}`}
              title={item.detail}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                item.type === 'con'
                  ? 'bg-destructive/10 text-loss border-destructive/25'
                  : 'bg-warning/10 text-warning-text border-warning/25'
              }`}
            >
              <FontAwesomeIcon
                icon={item.type === 'con' ? faTriangleExclamation : faCircleInfo}
                className="w-3 h-3 shrink-0"
              />
              <span>{item.title}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
