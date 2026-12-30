import { TradesToolbar } from './TradesToolbar';
import { PageSkeleton } from '@/components/ui/PageSkeleton';
import { TradesPending } from '@/app/trades/ManageTradesClient';

export default function Loading() {
  return (
    <PageSkeleton className="trades-page">
      <TradesToolbar />
      <TradesPending />
    </PageSkeleton>
  );
}
