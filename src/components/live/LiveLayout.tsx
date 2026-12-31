import { Fragment, type ReactNode } from 'react';
import { PnlFrame, MarketFrame, BreadthFrame, CapsFrame } from './MetricFrames';
import { PendingRankings } from './RankingFrame';
import { PendingDynamics } from './DynamicsFrame';
import Skeleton from '@/components/ui/Skeleton';

// The route fallback omits sections. Loaded pages pass null for absent charts.
const frames = { pnl: PnlFrame, market: MarketFrame, breadth: BreadthFrame, caps: CapsFrame };
type Metric = keyof typeof frames;
const metrics = Object.keys(frames) as Metric[];

export function MetricSlots({ cards }: { cards?: Record<Metric, ReactNode> }) {
  return metrics.map(key => {
    if (cards) return <Fragment key={key}>{cards[key]}</Fragment>;
    const Frame = frames[key];
    return (
      <div key={key} className="@container relative overflow-hidden rounded-xl border border-border bg-card-alt">
        <Frame />
      </div>
    );
  });
}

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
      {sections ? sections.header : <Skeleton className="h-14 rounded-xl" />}
      {sections ? sections.stats : <div className="live-metrics"><MetricSlots /></div>}
      {chartSlots.map(key => {
        if (sections && sections[key] == null) return null;
        const hide = downloading && key === 'dynamics';
        return (
          <div key={key} className={hide ? 'hidden' : `live-${key}`}>
            {sections ? sections[key] : key === 'dynamics' ? <PendingDynamics /> : <LiveChartPlaceholder />}
          </div>
        );
      })}
      {sections ? sections.rankings : (
        <div className={liveGrid}>
          <PendingRankings />
        </div>
      )}
    </div>
  );
}
