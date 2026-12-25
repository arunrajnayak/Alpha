'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck, faTriangleExclamation, faCircleInfo } from '@fortawesome/free-solid-svg-icons';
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

function ratingBadge(rating: ScorecardPillar['rating']): string {
  if (rating === 'Strong') return 'bg-success/15 text-gain border-success/30';
  if (rating === 'Good') return 'bg-chart-6/15 text-chart-6-text border-chart-6/30';
  if (rating === 'Moderate') return 'bg-warning/15 text-warning-text border-warning/30';
  return 'bg-destructive/15 text-loss border-destructive/30';
}

export default function MomentumScorecard({ scorecard, checklist }: MomentumScorecardProps) {
  const avgScore =
    scorecard.length > 0
      ? scorecard.reduce((sum, p) => sum + p.score, 0) / scorecard.length
      : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Scorecard (7 cols) */}
      <div className="glass-card panel-body lg:col-span-7 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="panel-title">Momentum Scorecard</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Quantitative health across 5 momentum & execution pillars
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-black tabular-nums leading-none" style={{ color: barColor(avgScore) }}>
              {avgScore.toFixed(1)}
              <span className="text-xs font-medium text-dim">/10</span>
            </div>
            <span className="text-[10px] uppercase tracking-wider text-dim font-semibold">
              Overall
            </span>
          </div>
        </div>

        <div className="space-y-3.5">
          {scorecard.map(pillar => (
            <div key={pillar.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-foreground">{pillar.label}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${ratingBadge(pillar.rating)}`}>
                    {pillar.rating}
                  </span>
                </div>
                <span className="text-xs font-black tabular-nums text-foreground">
                  {pillar.score.toFixed(1)}
                  <span className="text-dim font-normal">/10</span>
                </span>
              </div>
              <div className="h-2 rounded-full bg-raised overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${(pillar.score / pillar.maxScore) * 100}%`,
                    backgroundColor: barColor(pillar.score),
                  }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">{pillar.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Automated Pros & Cons (5 cols) */}
      <div className="glass-card panel-body lg:col-span-5 flex flex-col gap-3">
        <div>
          <h2 className="panel-title">Quick Health Checks</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Automated signals from trend, rank & liquidity rules
          </p>
        </div>

        {checklist.length === 0 ? (
          <p className="text-xs text-dim py-6 text-center">
            Insufficient historical data to evaluate health checks.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {checklist.map((item, i) => (
              <li
                key={`${item.title}-${i}`}
                className="flex items-start gap-2.5 rounded-xl bg-muted/40 border border-highlight/[0.05] px-3 py-2.5"
              >
                <FontAwesomeIcon
                  icon={
                    item.type === 'pro'
                      ? faCircleCheck
                      : item.type === 'con'
                      ? faTriangleExclamation
                      : faCircleInfo
                  }
                  className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                    item.type === 'pro'
                      ? 'text-gain'
                      : item.type === 'con'
                      ? 'text-loss'
                      : 'text-warning-text'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground">{item.title}</div>
                  <div className="text-[11px] text-muted-foreground leading-relaxed">{item.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
