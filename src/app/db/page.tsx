import { getDatabaseModels } from '@/app/actions/db';
import DatabaseViewer from './DatabaseViewer';

export const dynamic = 'force-dynamic';

export default async function DatabasePage() {
  const models = await getDatabaseModels();

  return (
    <div className="page-stack">
      <h1 className="page-title gradient-text">Database Viewer</h1>
      <DatabaseViewer models={models} />
    </div>
  );
}
