import { FieldPanel, PageSkeleton, TitleBar } from '@/components/ui/PageSkeleton';
import { PreferencesSkeleton } from './SettingsSkeleton';

export default function Loading() {
  return (
    <PageSkeleton>
      <TitleBar />
      <PreferencesSkeleton />
      <div className="panel-grid grid-cols-1 lg:grid-cols-2">
        {[0, 1, 2, 3].map(i => <FieldPanel key={i} rows={2} />)}
      </div>
    </PageSkeleton>
  );
}
