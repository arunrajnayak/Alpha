import { fetchDashboardData } from '@/app/actions/queries';
import { fetchPeriodContributors } from '@/app/actions/contributors';
import DashboardClient from './DashboardClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Dashboard | Alpha',
  description: 'Historical portfolio performance and analytics',
};

export default async function DashboardPage() {
  const contributorsPromise = fetchPeriodContributors().catch(() => null);
  const initialData = await fetchDashboardData().catch(() => null);
  return <DashboardClient initialData={initialData} contributorsPromise={contributorsPromise} />;
}
