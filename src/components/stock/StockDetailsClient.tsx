'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useLiveData } from '@/context/LiveDataContext';
import type { PriceUpdate } from '@/hooks/useUpstoxStream';
import { isMarketOpen as checkIsMarketOpen } from '@/lib/market-status-utils';
import {
  getStockFundamentalsBundle,
  type StockDetailsBundle,
  type StockFundamentalsBundle,
} from '@/app/actions/stock-details';
import { ProfilePlaceholder } from './StockPlaceholders';
import StockHeroHeader from './StockHeroHeader';
import InteractiveRangeChart from './InteractiveRangeChart';
import StockKeyStatsGrid from './StockKeyStatsGrid';
import MomentumScorecard from './MomentumScorecard';
import RankHistoryCard from './RankHistoryCard';
import FundamentalsSection from './FundamentalsSection';
import PeersAndBenchmarkSection from './PeersAndBenchmarkSection';
import EventsTimelineSection from './EventsTimelineSection';
import MyPositionSection from './MyPositionSection';
import StockNewsSection from './StockNewsSection';

const StockChartModal = dynamic(() => import('@/components/chart/StockChartModal'), { ssr: false });

function AboutStockCard({
  text,
  loading,
}: {
  text: string;
  loading: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = text.length > 150;
  return (
    <div className="glass-card panel-body sm:!py-3 flex flex-col justify-center h-full">
      {loading ? (
        <div className="animate-pulse"><ProfilePlaceholder /></div>
      ) : text ? (
        <>
          <p data-expanded={!collapsible || expanded} className={`profile-copy text-xs text-muted-foreground leading-[1.5] sm:line-clamp-9 ${collapsible && !expanded ? 'max-sm:line-clamp-3' : ''}`}>
            {text}
          </p>
          {collapsible && (
            <button
              type="button"
              className="self-start text-xs font-semibold text-primary-text -mb-2 sm:hidden"
              aria-expanded={expanded}
              onClick={() => setExpanded(value => !value)}
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </>
      ) : (
        <p className="text-xs text-dim">Company profile unavailable.</p>
      )}
    </div>
  );
}

interface StockDetailsClientProps {
  initialData: StockDetailsBundle;
}

function subscribeToMarketClock(refresh: () => void) {
  const timer = setInterval(refresh, 30_000);
  return () => clearInterval(timer);
}

const StockHeader = React.memo(function StockHeader(
  props: Omit<React.ComponentProps<typeof StockHeroHeader>, 'isMarketOpen'>
) {
  const marketOpen = React.useSyncExternalStore(subscribeToMarketClock, checkIsMarketOpen, () => false);
  return <StockHeroHeader {...props} isMarketOpen={marketOpen} />;
});

export default function StockDetailsClient({ initialData }: StockDetailsClientProps) {
  const { initialize, subscribeToInstruments, subscribeToPrices, privacyMode } = useLiveData();
  const [chartSource, setChartSource] = useState<{ symbol: string; bounds?: DOMRect }>();
  const chartOpen = chartSource?.symbol === initialData.symbol;

  const { quote, symbol } = initialData;
  const [tick, setTick] = useState<{ snapshot: StockDetailsBundle['quote']; price: PriceUpdate }>();
  const price = tick?.snapshot === quote ? tick.price : null;
  const livePrice = price?.ltp ?? quote.lastPrice;

  useEffect(() => initialize(), [initialize]);

  useEffect(() => {
    if (!initialData.instrumentKey) return;
    subscribeToInstruments([{ instrumentKey: initialData.instrumentKey, symbol: initialData.symbol }]);
  }, [initialData.instrumentKey, initialData.symbol, subscribeToInstruments]);

  useEffect(() => {
    return subscribeToPrices((updates: PriceUpdate[]) => {
      const match = updates.find(u => u.symbol.toUpperCase() === symbol);
      if (match && match.ltp > 0) {
        setTick(prev => {
          if (prev?.snapshot === quote && prev.price.ltp === match.ltp &&
              prev.price.change === match.change && prev.price.changePercent === match.changePercent) {
            return prev;
          }
          return { snapshot: quote, price: match };
        });
      }
    });
  }, [symbol, quote, subscribeToPrices]);

  const handleOpenAdvancedChart = useCallback((bounds?: DOMRect) => {
    setChartSource({ symbol: initialData.symbol, bounds });
  }, [initialData.symbol]);
  const handleRankClick = useCallback(() => {
    document.getElementById('rank-history-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const hasRankHistory = initialData.rankHistory.length > 1;

  return (
    <div className="page-stack stock-details">
        {/* 1. Hero Header */}
        <StockHeader
          data={initialData}
          onRankClick={hasRankHistory ? handleRankClick : undefined}
        />

        {/* 2. Primary Interactive Range Chart */}
        <InteractiveRangeChart
          symbol={initialData.symbol}
          dailyCandles={initialData.candles}
          livePrice={livePrice}
          previousClose={initialData.quote.previousClose}
          trades={initialData.position.trades}
          privacyMode={privacyMode}
          onOpenAdvancedChart={handleOpenAdvancedChart}
        />

        <StockSections initialData={initialData} privacyMode={privacyMode} />

        {/* Advanced Chart Modal (existing TradingView engine) */}
        {chartOpen && (
          <StockChartModal
            symbol={initialData.symbol}
            isOpen={chartOpen}
            source={chartSource?.bounds}
            onClose={() => setChartSource(undefined)}
            privacyMode={privacyMode}
            holding={{
              symbol: initialData.symbol,
              currentPrice: livePrice,
              dayChange: price?.change ?? quote.change ?? undefined,
              dayChangePercent: price?.changePercent ?? quote.changePercent ?? undefined,
              marketCapCategory: initialData.marketCapCategory ?? undefined,
              sector: initialData.sector ?? undefined,
              currentValue: initialData.position.status === 'held' ? initialData.position.currentValue : undefined,
              totalPnlPercent: initialData.position.status === 'held' ? initialData.position.unrealizedPnLPct : undefined,
            }}
          />
        )}
    </div>
  );
}

// Keep analytics and fundamentals out of live quote renders.
const StockSections = React.memo(function StockSections({
  initialData, privacyMode,
}: StockDetailsClientProps & { privacyMode: boolean }) {
  // Fetch Upstox fundamentals once and share between top About blurb and Fundamentals section
  const [result, setResult] = useState<{ isin: string; bundle: StockFundamentalsBundle | null }>();
  const fundamentalsLoading = Boolean(initialData.isin && result?.isin !== initialData.isin);
  const fundamentals = result?.isin === initialData.isin ? result?.bundle ?? null : null;

  useEffect(() => {
    const isin = initialData.isin;
    if (!isin) return;
    let cancelled = false;
    getStockFundamentalsBundle(isin)
      .catch(() => null)
      .then(bundle => {
        if (!cancelled) setResult({ isin, bundle });
      });
    return () => {
      cancelled = true;
    };
  }, [initialData.isin]);

  const existingPeerSymbols = React.useMemo(() => initialData.peers.map(p => p.symbol), [initialData.peers]);
  const hasRankHistory = initialData.rankHistory.length > 1;
  const aboutText = fundamentals?.profile?.company_profile || fundamentals?.profile?.description || '';

  return (
    <>
      {/* 3. About (50%) & Key Statistics (50%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 items-stretch">
        <AboutStockCard
          text={aboutText}
          loading={Boolean(fundamentalsLoading && initialData.isin)}
        />
        <StockKeyStatsGrid
          data={initialData}
          fundamentals={fundamentals}
          fundamentalsLoading={fundamentalsLoading}
        />
      </div>

      {/* 4. Momentum Scorecard & Rank History (50/50 row) */}
      <div className={`grid grid-cols-1 ${hasRankHistory ? 'lg:grid-cols-2' : ''} gap-2 sm:gap-4 items-stretch`}>
        <MomentumScorecard scorecard={initialData.scorecard} />
        {hasRankHistory && (
          <RankHistoryCard
            id="rank-history-card"
            rankHistory={initialData.rankHistory}
            isCurrentlyRanked={initialData.screener.rank !== null}
          />
        )}
      </div>

      {/* 5. Sector Peers (full width with P/E) */}
      <PeersAndBenchmarkSection data={initialData} />

      {/* 6. Fundamentals (P/E vs Sector, Statements, Shareholding) */}
      <FundamentalsSection
        symbol={initialData.symbol}
        isin={initialData.isin}
        existingPeerSymbols={existingPeerSymbols}
        bundle={fundamentals}
        loading={fundamentalsLoading}
      />

      {/* 7. News (past 7 days from Upstox News API; auto-hides if empty) */}
      <StockNewsSection instrumentKey={initialData.instrumentKey} />

      {/* 8. Events & Trades (2-column compact row) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 items-start">
        <EventsTimelineSection
          symbol={initialData.symbol}
          events={initialData.events}
        />
        <MyPositionSection
          symbol={initialData.symbol}
          position={initialData.position}
          events={initialData.events}
          privacyMode={privacyMode}
        />
      </div>
    </>
  );
});
