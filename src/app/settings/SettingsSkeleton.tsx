import { FieldPanel } from '@/components/ui/PageSkeleton';
import { BrokerGrid, PreferenceGrid, Preferences, Freshness } from './SettingsGrids';
export function PreferencesSkeleton() {
  return (
    <>
      <BrokerGrid>
        <FieldPanel rows={2} />
        <FieldPanel rows={2} />
      </BrokerGrid>
      <PreferenceGrid>
        <Preferences>
          <FieldPanel rows={6} />
        </Preferences>
        <Freshness>
          <FieldPanel rows={5} />
        </Freshness>
      </PreferenceGrid>
    </>
  );
}
