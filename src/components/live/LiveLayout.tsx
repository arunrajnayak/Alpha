import type { ReactNode } from 'react';
import { CardReveals, ViewportCard } from '@/components/ui/CardReveals';
import { MetricSlots } from './MetricFrames';
import { PendingRankings } from './RankingFrame';
import { PendingDynamics } from './DynamicsFrame';
import Skeleton from '@/components/ui/Skeleton';

export function LiveChartPlaceholder() {
  return <Skeleton className="min-h-[var(--slot-height)] rounded-xl" />;
}

const chartSlots = ['intraday', 'heatmap', 'dynamics'] as const;
type Sections = Record<typeof chartSlots[number], ReactNode> & {
  header: ReactNode;
  stats: ReactNode;
  rankings: ReactNode;
};

export const liveGrid = 'grid lg:auto-rows-fr gap-[var(--live-gap)] grid-cols-1 lg:grid-cols-3';

export default function LiveLayout({ sections, downloading = false }: {
  sections?: Sections;
  downloading?: boolean;
}) {
  return (
    <div
      id="live-dashboard-content"
      aria-busy={!sections}
      data-downloading={downloading ? 'true' : undefined}
      className={`page-stack live-stack ${downloading ? 'snapshot-capturing' : ''}`}
    >
      <div className="live-toolbar">{sections ? sections.header : <Skeleton className="h-full rounded-xl" />}</div>
      <CardReveals instant={!sections || downloading}>
        {sections ? sections.stats : <MetricSlots />}
        {chartSlots.map(key => {
          if (sections && sections[key] == null) return null;
          const hide = downloading && key === 'dynamics';
          return (
            <ViewportCard key={key} className={hide ? 'hidden' : `live-${key}`}>
              {sections ? sections[key] : key === 'dynamics' ? <PendingDynamics /> : <LiveChartPlaceholder />}
            </ViewportCard>
          );
        })}
        {sections ? sections.rankings : (
          <div className={liveGrid}>
            <PendingRankings />
          </div>
        )}
      </CardReveals>
    </div>
  );
}
