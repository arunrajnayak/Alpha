'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useLiveData } from '@/context/LiveDataContext';
import type { PriceUpdate } from '@/hooks/useUpstoxStream';
import { isMarketOpen as checkIsMarketOpen } from '@/lib/market-status-utils';
import {
  getStockFundamentalsBundle,
  type StockDetailsBundle,
  type StockFundamentalsBundle,
} from '@/app/actions/stock-details';
import StockHeroHeader from './StockHeroHeader';
import InteractiveRangeChart from './InteractiveRangeChart';
import StockKeyStatsGrid from './StockKeyStatsGrid';
import MomentumScorecard from './MomentumScorecard';
import RankHistoryCard from './RankHistoryCard';
import FundamentalsSection from './FundamentalsSection';
import { TrailingReturnsCard, DmaLadderCard } from './QuantMetricsSection';
import PeersAndBenchmarkSection from './PeersAndBenchmarkSection';
import EventsTimelineSection from './EventsTimelineSection';
import MyPositionSection from './MyPositionSection';

const StockChartModal = dynamic(() => import('@/components/chart/StockChartModal'), { ssr: false });

function AboutStockSummary({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const ref = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    setExpanded(false);
  }, [text]);

  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const check = () => setCanExpand(el.scrollHeight > el.clientHeight + 1);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [text, expanded]);

  return (
    <div className="space-y-1">
      <p
        ref={ref}
        className={`text-xs text-muted-foreground leading-relaxed ${expanded ? '' : 'line-clamp-3'}`}
      >
        {text}
      </p>
      <div className="h-4 flex items-center">
        {(canExpand || expanded) && (
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="text-[11px] font-semibold text-primary-text hover:text-primary-200 transition-colors cursor-pointer leading-none"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
    </div>
  );
}

function AboutStockSkeleton() {
  return (
    <div className="space-y-1" aria-hidden="true">
      <div className="space-y-1.5 py-0.5">
        <div className="h-3.5 w-full rounded bg-raised/70 animate-pulse" />
        <div className="h-3.5 w-[96%] rounded bg-raised/70 animate-pulse" />
        <div className="h-3.5 w-[78%] rounded bg-raised/70 animate-pulse" />
      </div>
      <div className="h-4 flex items-center">
        <div className="h-2.5 w-16 rounded bg-raised/60 animate-pulse" />
      </div>
    </div>
  );
}

interface StockDetailsClientProps {
  initialData: StockDetailsBundle;
}

export default function StockDetailsClient({ initialData }: StockDetailsClientProps) {
  const { initialize, subscribeToInstruments, subscribeToPrices, privacyMode } = useLiveData();
  const [chartOpen, setChartOpen] = useState(false);

  const [livePrice, setLivePrice] = useState(initialData.quote.lastPrice);
  const [dayChange, setDayChange] = useState<number | null>(initialData.quote.change);
  const [dayChangePercent, setDayChangePercent] = useState<number | null>(initialData.quote.changePercent);
  const [marketOpen, setMarketOpen] = useState(false);

  // Fetch Upstox fundamentals once and share between top About blurb and Fundamentals section
  const [fundamentals, setFundamentals] = useState<StockFundamentalsBundle | null>(null);
  const [fundamentalsLoading, setFundamentalsLoading] = useState(Boolean(initialData.isin));

  useEffect(() => {
    if (!initialData.isin) {
      setFundamentals(null);
      setFundamentalsLoading(false);
      return;
    }
    let cancelled = false;
    setFundamentalsLoading(true);
    getStockFundamentalsBundle(initialData.isin)
      .then(res => {
        if (!cancelled) setFundamentals(res);
      })
      .catch(() => {
        if (!cancelled) setFundamentals(null);
      })
      .finally(() => {
        if (!cancelled) setFundamentalsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialData.isin]);

  // Sync state when navigating between symbols
  useEffect(() => {
    setLivePrice(initialData.quote.lastPrice);
    setDayChange(initialData.quote.change);
    setDayChangePercent(initialData.quote.changePercent);
  }, [initialData.symbol, initialData.quote.lastPrice, initialData.quote.change, initialData.quote.changePercent]);

  // Single shared WebSocket feed
  useEffect(() => {
    setMarketOpen(checkIsMarketOpen());
    const cleanup = initialize();
    const timer = setInterval(() => setMarketOpen(checkIsMarketOpen()), 30_000);
    return () => {
      clearInterval(timer);
      cleanup?.();
    };
  }, [initialize]);

  useEffect(() => {
    if (!initialData.instrumentKey) return;
    subscribeToInstruments([{ instrumentKey: initialData.instrumentKey, symbol: initialData.symbol }]);
  }, [initialData.instrumentKey, initialData.symbol, subscribeToInstruments]);

  useEffect(() => {
    const upper = initialData.symbol.toUpperCase();
    const unsubscribe = subscribeToPrices((updates: PriceUpdate[]) => {
      const match = updates.find(u => u.symbol.toUpperCase() === upper);
      if (match && match.ltp > 0) {
        setLivePrice(match.ltp);
        if (match.change !== undefined) setDayChange(match.change);
        if (match.changePercent !== undefined) setDayChangePercent(match.changePercent);
      }
    });
    return () => unsubscribe();
  }, [initialData.symbol, subscribeToPrices]);

  const handleOpenAdvancedChart = useCallback(() => setChartOpen(true), []);
  const handleRankClick = useCallback(() => {
    document.getElementById('rank-history-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const existingPeerSymbols = initialData.peers.map(p => p.symbol);
  const hasRankHistory = initialData.rankHistory.length > 1;
  const aboutText = fundamentals?.profile?.company_profile || fundamentals?.profile?.description || '';

  return (
    <div className="page-frame py-4 md:py-6">
      <div className="page-stack">
        {/* 1. Hero Header + compact company overview */}
        <div className="space-y-2">
          <StockHeroHeader
            data={initialData}
            isMarketOpen={marketOpen}
            onRankClick={hasRankHistory ? handleRankClick : undefined}
          />
          {fundamentalsLoading && initialData.isin ? (
            <AboutStockSkeleton />
          ) : aboutText ? (
            <AboutStockSummary text={aboutText} />
          ) : null}
        </div>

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

        {/* 3. Key Statistics & Moving Averages Ladder (50/50 row) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          <StockKeyStatsGrid
            data={initialData}
            livePrice={livePrice}
            fundamentals={fundamentals}
            fundamentalsLoading={fundamentalsLoading}
          />
          <DmaLadderCard data={initialData} />
        </div>

        {/* 4. Momentum Scorecard & Rank History (50/50 row) */}
        <div className={`grid grid-cols-1 ${hasRankHistory ? 'lg:grid-cols-2' : ''} gap-4 items-stretch`}>
          <MomentumScorecard
            scorecard={initialData.scorecard}
            checklist={initialData.healthChecklist}
          />
          {hasRankHistory && (
            <RankHistoryCard id="rank-history-card" rankHistory={initialData.rankHistory} />
          )}
        </div>

        {/* 5. Trailing Absolute Returns (full width) */}
        <TrailingReturnsCard data={initialData} />

        {/* 6. Sector Peers (full width with P/E) */}
        <PeersAndBenchmarkSection data={initialData} />

        {/* 6. Fundamentals (P/E vs Sector, Statements, Shareholding) */}
        <FundamentalsSection
          symbol={initialData.symbol}
          isin={initialData.isin}
          existingPeerSymbols={existingPeerSymbols}
          bundle={fundamentals}
          loading={fundamentalsLoading}
        />

        {/* 7. Events & Trades (2-column compact row) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <EventsTimelineSection
            symbol={initialData.symbol}
            events={initialData.events}
          />
          <MyPositionSection
            symbol={initialData.symbol}
            position={initialData.position}
            privacyMode={privacyMode}
          />
        </div>

        {/* Advanced Chart Modal (existing TradingView engine) */}
        {chartOpen && (
          <StockChartModal
            symbol={initialData.symbol}
            isOpen={chartOpen}
            onClose={() => setChartOpen(false)}
            privacyMode={privacyMode}
            holding={{
              symbol: initialData.symbol,
              currentPrice: livePrice,
              dayChange: dayChange ?? undefined,
              dayChangePercent: dayChangePercent ?? undefined,
              marketCapCategory: initialData.marketCapCategory ?? undefined,
              sector: initialData.sector ?? undefined,
              currentValue: initialData.position.status === 'held' ? initialData.position.currentValue : undefined,
              totalPnlPercent: initialData.position.status === 'held' ? initialData.position.unrealizedPnLPct : undefined,
            }}
          />
        )}
      </div>
    </div>
  );
}
