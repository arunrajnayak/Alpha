import { ToolsGrid } from './SettingsGrids';
import { FieldPanel } from '@/components/ui/PageSkeleton';
import { SettingsContainer } from './SettingsLayout';
import { PreferencesSkeleton } from './SettingsSkeleton';

export default function Loading() {
  return (
    <SettingsContainer>
      <PreferencesSkeleton />
      <ToolsGrid>
        {[0, 1, 2, 3].map((i) => (
          <FieldPanel key={i} rows={2} />
        ))}
      </ToolsGrid>
    </SettingsContainer>
  );
}
