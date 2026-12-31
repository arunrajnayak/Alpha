import { StockLayout } from '@/components/stock/StockLayout';

export default function StockDetailsLoading() {
  return <div aria-busy className="animate-pulse"><StockLayout /></div>;
}
