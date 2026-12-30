import { MarketLayout } from './MarketLayout';

export default function Loading() {
  return <div aria-busy className="motion-safe:animate-pulse"><MarketLayout /></div>;
}
