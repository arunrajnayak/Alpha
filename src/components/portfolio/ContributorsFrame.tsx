import { Bar } from '@/components/ui/PageSkeleton';

export const LEADERBOARD_LIMIT = 6;
export const contributorGrid = (privacyMode: boolean) =>
  `grid grid-cols-1 ${privacyMode ? '' : 'sm:grid-cols-3'} gap-2 md:gap-3`;
export const contributorMetric = 'rounded-xl bg-inset/40 border border-border-subtle px-2.5 py-2 md:px-4 md:py-3 flex flex-col justify-between gap-1 max-md:min-h-[82px]';

// Reuse the mobile fallback while the route, contributor data and chart bundle load.
export function ContributorsPlaceholder({ privacyMode, phoneOnly = false }: {
  privacyMode: boolean;
  phoneOnly?: boolean;
}) {
  return (
    <div aria-hidden className={`glass-card p-[var(--panel-padding)] animate-pulse ${phoneOnly ? 'md:hidden' : 'md:p-6'}`}>
      <div className="flex flex-col md:flex-row justify-between gap-2 mb-2 md:gap-4 md:mb-6">
        <Bar className="h-9 md:h-8 w-64" />
        <Bar className="h-[var(--compact-height)] md:h-8 w-96" />
      </div>
      <div className={`${contributorGrid(privacyMode)} mb-2 md:mb-6 md:grid-cols-3`}>
        {[0, 1, 2].map(i => (
          <div key={i} className={`${contributorMetric} md:h-20 md:bg-muted/50 md:border-0 ${privacyMode && i > 0 ? 'max-md:hidden' : ''}`}>
            <Bar className="h-3 w-1/3 md:hidden" />
            <Bar className="h-5 w-1/2 md:hidden" />
            <Bar className="h-2 w-2/3 md:hidden" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 md:gap-4">
        {[0, 1].map(side => (
          <div key={side} className="rounded-xl bg-muted/40 md:h-72">
            <div className="px-2 md:hidden">
              <Bar className="h-9 w-1/2" />
              {Array.from({length: LEADERBOARD_LIMIT}, (_, i) => (
                <div key={i} className="flex min-h-11 items-center justify-between">
                  <Bar className="w-1/3 h-3" /><Bar className="w-1/4 h-3" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
