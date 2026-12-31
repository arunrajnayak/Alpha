import { ToolsGrid } from './SettingsGrids';
import { FieldPanel } from '@/components/ui/PageSkeleton';
import { PreferencesSkeleton } from './SettingsSkeleton';

export default function Loading() {
  return (
    <div className="page-stack">
      <span role="status" className="sr-only">Loading page…</span>
      <h1 className="page-title">
        <span className="gradient-text">Settings</span>
      </h1>
      <div aria-hidden="true" className="page-stack animate-pulse">
        <PreferencesSkeleton />
        <ToolsGrid>
          {[0, 1, 2, 3].map(i => <FieldPanel key={i} rows={2} />)}
        </ToolsGrid>
      </div>
    </div>
  );
}
