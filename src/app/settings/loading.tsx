import { ToolsGrid } from './SettingsGrids';
import { FieldPanel, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { PreferencesSkeleton } from './SettingsSkeleton';

export default function Loading() {
  return (
    <PageSkeleton>
      <TitleBar />
      <PreferencesSkeleton />
      <ToolsGrid>
        {[0, 1, 2, 3].map(i => <FieldPanel key={i} rows={2} />)}
      </ToolsGrid>
    </PageSkeleton>
  );
}
