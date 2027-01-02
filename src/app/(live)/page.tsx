import { fetchNseIndices } from '@/app/actions/nse';
import { getIntradayPnLHistory, getLiveDashboardData } from '@/app/actions/live';
import LivePageClient from '../LivePageClient';

export const dynamic = 'force-dynamic';

export default async function LivePage() {
  // Stream secondary values independently so a slow benchmark or chart
  // cannot delay the portfolio or the client's WebSocket connection.
  const initialIndices = fetchNseIndices().catch(() => []);
  const initialHistory = getIntradayPnLHistory().catch(() => []);
  const initialData = await getLiveDashboardData(false, false).catch(() => null);

  return <LivePageClient initialData={initialData} initialIndices={initialIndices} initialHistory={initialHistory} />;
}
