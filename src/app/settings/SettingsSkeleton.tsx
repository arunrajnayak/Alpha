import { FieldPanel } from '@/components/ui/PageSkeleton';

export function PreferencesSkeleton() {
  return (
    <>
      <div className="panel-grid grid-cols-1 md:grid-cols-2">
        <FieldPanel rows={2} />
        <FieldPanel rows={2} />
      </div>
      <div className="panel-grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8"><FieldPanel rows={6} /></div>
        <div className="lg:col-span-4"><FieldPanel rows={5} /></div>
      </div>
    </>
  );
}
