import { fetchPortfolioHoldings } from '@/app/actions/queries';
import PortfolioPage from './PortfolioPage';

export const dynamic = 'force-dynamic';

export default function Portfolio() {
  return <PortfolioPage initial={fetchPortfolioHoldings().catch(() => null)} />;
}
