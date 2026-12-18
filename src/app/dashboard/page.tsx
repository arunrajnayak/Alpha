import { fetchDashboardData } from '@/app/actions/queries';
import { fetchPeriodContributors } from '@/app/actions/contributors';
import DashboardClient from './DashboardClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Dashboard | Alpha',
  description: 'Historical portfolio performance and analytics',
};

export default async function DashboardPage() {
  const [initialData, initialContributors] = await Promise.all([
    fetchDashboardData().catch(() => null),
    fetchPeriodContributors().catch(() => null),
  ]);

  return (
    <DashboardClient
      initialData={initialData}
      initialContributors={initialContributors}
    />
  );
}
