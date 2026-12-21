import { Suspense } from 'react';
import MarketHealthDashboard from '@/components/market/MarketHealthDashboard';
import InstitutionalActivityChart from '@/components/market/InstitutionalActivityChart';
import MarketOverviewClient from './MarketOverviewClient';
import { fetchAllIndexSummaries, fetchMarketOverview } from '@/app/actions/market-overview';
import { fetchNSEMarketBreadth, fetchMarketHealthHistory, getIntradayMarketBreadth } from '@/app/actions/market-breadth';
import { fetchInstitutionalActivity } from '@/app/actions/institutional';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Markets health | Alpha',
  description: 'Market Breadth, Advances/Declines, Moves Distribution, and Market Health Dashboard',
};

async function HealthTrends({ result }: { result: Promise<Awaited<ReturnType<typeof fetchMarketHealthHistory>> | null> }) {
  return <MarketHealthDashboard initialData={await result} />;
}

async function InstitutionalActivity({ result }: { result: Promise<Awaited<ReturnType<typeof fetchInstitutionalActivity>> | null> }) {
  return <InstitutionalActivityChart initialData={await result} />;
}

export default async function MarketPage() {
  // Start all requests together, but stream the two historical panels independently.
  const health = fetchMarketHealthHistory('1Y').catch(() => null);
  const activity = fetchInstitutionalActivity('Daily').catch(() => null);
  const [summariesRes, breadthData, intradayData, initialOverview] = await Promise.all([
    fetchAllIndexSummaries().catch(() => ({ summaries: [], tokenStatus: undefined })),
    fetchNSEMarketBreadth().catch(() => null),
    getIntradayMarketBreadth().catch(() => null),
    fetchMarketOverview('NIFTY Total Market').catch(() => null),
  ]);

  return (
    <MarketOverviewClient
      initialSummaries={summariesRes.summaries}
      initialData={initialOverview}
      initialTokenStatus={summariesRes.tokenStatus || initialOverview?.tokenStatus}
      initialBreadthData={breadthData}
      initialIntradayData={intradayData}
    >
      <section id="health" className="scroll-mt-4">
        <Suspense fallback={<div className="h-96 rounded-2xl bg-slate-900/60 animate-pulse" />}>
          <HealthTrends result={health} />
        </Suspense>
      </section>
      <section id="activity" className="scroll-mt-4">
        <Suspense fallback={<div className="h-96 rounded-2xl bg-slate-900/60 animate-pulse" />}>
          <InstitutionalActivity result={activity} />
        </Suspense>
      </section>
    </MarketOverviewClient>
  );
}
