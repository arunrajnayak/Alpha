import { Suspense } from 'react';
import { getLiveDashboardData } from '@/app/actions/live';
import LiveLoading from '@/components/live/LiveLoading';
import LivePageClient from './LivePageClient';

export const dynamic = 'force-dynamic';

async function LivePageContent() {
  const initialData = await getLiveDashboardData().catch(() => null);

  return <LivePageClient initialData={initialData} />;
}

export default function LivePage() {
  return (
    <Suspense fallback={<LiveLoading />}>
      <LivePageContent />
    </Suspense>
  );
}
