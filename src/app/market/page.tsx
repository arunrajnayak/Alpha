import { HealthPlaceholder } from './MarketSkeleton';
import { ChartPanel } from '@/components/ui/PageSkeleton';
import { after } from 'next/server';
import { MOOD_TTL } from '@/lib/live-mood';
import { latestMood, prepareFirstMoodSnapshot } from '@/lib/live-mood-store';
import { Suspense } from 'react';
import MarketHealthDashboard from '@/components/market/MarketHealthDashboard';
import InstitutionalActivityChart from '@/components/market/InstitutionalActivityChart';
import MarketOverviewClient from './MarketOverviewClient';
import { fetchAllIndexSummaries, fetchMarketOverview } from '@/app/actions/market-overview';
import { fetchNSEMarketBreadth, fetchMarketHealthHistory, getIntradayMarketBreadth } from '@/app/actions/market-breadth';
import { fetchInstitutionalActivity } from '@/app/actions/institutional';

export const maxDuration = 300;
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
  // Begin all reads together. Stream history, intraday and constituent data independently.
  const health = fetchMarketHealthHistory('1Y').catch(() => null);
  const activity = fetchInstitutionalActivity('Daily').catch(() => null);
  const intraday = getIntradayMarketBreadth().catch(() => null);
  const overview = fetchMarketOverview('NIFTY Total Market').catch(() => null);
  const [summariesRes, breadthData] = await Promise.all([
    fetchAllIndexSummaries().catch(() => ({ summaries: [], tokenStatus: undefined })),
    fetchNSEMarketBreadth().catch(() => null),
  ]);

  let initialMood = breadthData?.mood;
  if (breadthData?.marketStatus === 'OPEN' && !breadthData.mood) {
    const reading = await latestMood().catch(() => null);
    if (reading?.asOf && Date.now() - reading.asOf < MOOD_TTL) {
      initialMood = reading;
    } else if (!reading && process.env.VERCEL_ENV === 'production') {
      after(async () => {
        try {
          await prepareFirstMoodSnapshot();
        } catch (error) {
          console.error('[LiveMMI] First snapshot failed', error);
        }
      });
    }
  }

  return (
    <MarketOverviewClient
      initialSummaries={summariesRes.summaries}
      overviewRequest={overview}
      initialTokenStatus={summariesRes.tokenStatus || breadthData?.tokenStatus}
      initialBreadthData={breadthData && { ...breadthData, mood: initialMood }}
      intradayRequest={intraday}
    >
      <section id="health" className="scroll-mt-4">
        <Suspense fallback={<div className="motion-safe:animate-pulse"><HealthPlaceholder /></div>}>
          <HealthTrends result={health} />
        </Suspense>
      </section>
      <section id="activity" className="scroll-mt-4">
        <Suspense fallback={<ChartPanel className="h-96 motion-safe:animate-pulse" />}>
          <InstitutionalActivity result={activity} />
        </Suspense>
      </section>
    </MarketOverviewClient>
  );
}
