import { fetchNseIndices } from '@/app/actions/nse';
import Unlock from './Unlock';

export default async function LockedPage() {
  const indices = await fetchNseIndices().catch(() => []);
  return <Unlock indices={indices.slice(0, 2).map(({name, percentChange}) => ({ name, percentChange }))} />;
}
