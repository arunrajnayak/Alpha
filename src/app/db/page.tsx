import { getDatabaseModels } from '@/app/actions/db';
import DatabaseViewer from './DatabaseViewer';

export const dynamic = 'force-dynamic';

export default async function DatabasePage() {
  const models = await getDatabaseModels();

  return <DatabaseViewer models={models} />;
}
