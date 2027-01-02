import { BrokerGrid, PreferenceGrid, Preferences, Freshness } from './SettingsGrids';
import { Bar, FieldPanel } from '@/components/ui/PageSkeleton';

export function PreferencesSkeleton() {
  return (
    <>
      <BrokerGrid>
        {[0, 1].map(i => (
          <div key={i} className="glass-card panel-body flex flex-col gap-2 md:gap-3">
            <div className="flex h-10 items-center justify-between gap-2">
              <Bar className="h-5 w-40" />
              <Bar className="h-6 w-20 rounded-full" />
            </div>
            <Bar className="h-[var(--control-height)]" />
          </div>
        ))}
      </BrokerGrid>
      <PreferenceGrid>
        <Preferences>
          <div className="glass-card panel-body flex flex-col gap-2 md:gap-4">
            <Bar className="h-8 w-40" />
            {[0, 1, 2].map(i => <Bar key={i} className="h-[104px] sm:h-[70px]" />)}
          </div>
        </Preferences>
        <Freshness><FieldPanel rows={4} /></Freshness>
      </PreferenceGrid>
    </>
  );
}
