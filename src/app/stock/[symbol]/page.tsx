import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getStockDetailsBundle } from '@/app/actions/stock-details';
import StockDetailsClient from '@/components/stock/StockDetailsClient';

export const dynamic = 'force-dynamic';

interface StockPageProps {
  params: Promise<{ symbol: string }>;
}

export async function generateMetadata({ params }: StockPageProps): Promise<Metadata> {
  const { symbol } = await params;
  const clean = decodeURIComponent(symbol).toUpperCase();
  return {
    title: `${clean} · Stock Details | Alpha`,
    description: `Live price, interactive range chart, momentum scorecard, fundamentals, peers and portfolio position for ${clean}.`,
  };
}

export default async function StockDetailsPage({ params }: StockPageProps) {
  const { symbol } = await params;
  const bundle = await getStockDetailsBundle(symbol);

  if (!bundle) {
    notFound();
  }

  return <StockDetailsClient key={bundle.symbol} initialData={bundle} />;
}
