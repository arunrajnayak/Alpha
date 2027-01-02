import { Bar } from '@/components/ui/PageSkeleton';

export const equitySeries = [
  { key: 'portfolioNAV', label: 'My NAV', color: 'var(--primary)' },
  { key: 'niftyNAV', label: 'Nifty', color: 'var(--accent-violet)' },
  { key: 'nifty500Momentum50NAV', label: 'N500M50', color: 'var(--success)' },
  { key: 'niftyMidcap100NAV', label: 'Midcap 100', color: 'var(--caution)' },
  { key: 'niftySmallcap250NAV', label: 'Smallcap 250', color: '#ec4899' },
  { key: 'niftyMicrocap250NAV', label: 'Microcap 250', color: 'var(--notice-text)' },
];
export const equityMinHeight = 400;
export const equityPlot = 'h-[280px] md:h-[380px] w-full mt-2';
export const equityHeading = 'page-toolbar mb-2';

export function PhoneEquitySkeleton() {
  return (
    <div aria-hidden className="flex flex-col animate-pulse md:hidden" style={{ minHeight: equityMinHeight }}>
      <div className={equityHeading}>
        <Bar className="h-8 w-36" />
        <Bar className="h-[var(--compact-height)] w-full" />
      </div>
      <div className={equityPlot}>
        <Bar className="h-full w-full" />
      </div>
      <div className="chart-legend equity-legend">
        {equitySeries.map(({ key }) => (
          <span key={key} className="flex items-center h-[25px] pointer-coarse:h-11">
            <Bar className="w-20 h-2.5" />
          </span>
        ))}
      </div>
    </div>
  );
}
