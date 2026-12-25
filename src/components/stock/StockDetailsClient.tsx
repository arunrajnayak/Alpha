'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import { useLiveData } from '@/context/LiveDataContext';
import type { PriceUpdate } from '@/hooks/useUpstoxStream';
import { isMarketOpen as checkIsMarketOpen } from '@/lib/market-status-utils';
import type { StockDetailsBundle } from '@/app/actions/stock-details';
import StockHeroHeader from './StockHeroHeader';
import InteractiveRangeChart from './InteractiveRangeChart';
import PriceRangesCard from './PriceRangesCard';
import StockKeyStatsGrid from './StockKeyStatsGrid';
import StockMarketDepthCard from './StockMarketDepthCard';
import MomentumScorecard from './MomentumScorecard';
import FundamentalsSection from './FundamentalsSection';
import QuantMetricsSection from './QuantMetricsSection';
import PeersAndBenchmarkSection from './PeersAndBenchmarkSection';
import EventsTimelineSection from './EventsTimelineSection';
import MyPositionSection from './MyPositionSection';

const StockChartModal = dynamic(() => import('@/components/chart/StockChartModal'), { ssr: false });
const RankHistoryModal = dynamic(() => import('@/components/screener/RankHistoryModal'), { ssr: false });

type TabKey = 'overview' | 'fundamentals' | 'quant' | 'peers' | 'events' | 'position';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'fundamentals', label: 'Fundamentals' },
  { key: 'quant', label: 'Quant & Momentum' },
  { key: 'peers', label: 'Peers & Benchmark' },
  { key: 'events', label: 'Events' },
  { key: 'position', label: 'My Position' },
];

interface StockDetailsClientProps {
  initialData: StockDetailsBundle;
}

export default function StockDetailsClient({ initialData }: StockDetailsClientProps) {
  const { initialize, subscribeToInstruments, subscribeToPrices, privacyMode } = useLiveData();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [chartOpen, setChartOpen] = useState(false);
  const [rankModalOpen, setRankModalOpen] = useState(false);

  const [livePrice, setLivePrice] = useState(initialData.quote.lastPrice);
  const [dayChange, setDayChange] = useState<number | null>(initialData.quote.change);
  const [dayChangePercent, setDayChangePercent] = useState<number | null>(initialData.quote.changePercent);
  const [marketOpen, setMarketOpen] = useState(false);

  // Sync state when navigating between symbols
  useEffect(() => {
    setLivePrice(initialData.quote.lastPrice);
    setDayChange(initialData.quote.change);
    setDayChangePercent(initialData.quote.changePercent);
    setActiveTab('overview');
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
  const handleOpenRankHistory = useCallback(() => setRankModalOpen(true), []);

  const existingPeerSymbols = initialData.peers.map(p => p.symbol);

  return (
    <div className="page-frame py-4 md:py-6">
      <div className="page-stack">
        {/* Hero Header */}
        <StockHeroHeader
          data={initialData}
          livePrice={livePrice}
          dayChange={dayChange}
          dayChangePercent={dayChangePercent}
          isMarketOpen={marketOpen}
          onOpenAdvancedChart={handleOpenAdvancedChart}
          onOpenRankHistory={initialData.rankHistory.length > 0 ? handleOpenRankHistory : undefined}
        />

        {/* Primary Interactive Range Chart */}
        <InteractiveRangeChart
          symbol={initialData.symbol}
          dailyCandles={initialData.candles}
          livePrice={livePrice}
          previousClose={initialData.quote.previousClose}
          trades={initialData.position.trades}
          privacyMode={privacyMode}
          onOpenAdvancedChart={handleOpenAdvancedChart}
        />

        {/* Tab Bar */}
        <div className="sticky top-16 z-30 -mx-1 px-1 py-1 bg-background/85 backdrop-blur-lg">
          <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-2xl bg-card/80 border border-border">
            {TABS.map(tab => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    isActive ? 'text-primary-100' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="stock-details-tab-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-primary-strong/25 via-brand-secondary/25 to-brand-highlight/20 border border-primary/30"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {tab.label}
                    {tab.key === 'position' && initialData.position.status === 'held' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-gain" />
                    )}
                    {tab.key === 'events' && initialData.events.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-glass-hover text-subtle tabular-nums">
                        {initialData.events.length}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Tab Content */}
        <div className="min-h-[320px]">
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-4">
                  <PriceRangesCard data={initialData} livePrice={livePrice} />
                  <StockKeyStatsGrid data={initialData} />
                </div>
                <div className="lg:col-span-5">
                  <StockMarketDepthCard symbol={initialData.symbol} />
                </div>
              </div>
              <MomentumScorecard
                scorecard={initialData.scorecard}
                checklist={initialData.healthChecklist}
              />
            </div>
          )}

          {activeTab === 'fundamentals' && (
            <FundamentalsSection
              symbol={initialData.symbol}
              isin={initialData.isin}
              existingPeerSymbols={existingPeerSymbols}
            />
          )}

          {activeTab === 'quant' && <QuantMetricsSection data={initialData} />}

          {activeTab === 'peers' && <PeersAndBenchmarkSection data={initialData} />}

          {activeTab === 'events' && (
            <EventsTimelineSection
              symbol={initialData.symbol}
              events={initialData.events}
              privacyMode={privacyMode}
            />
          )}

          {activeTab === 'position' && (
            <MyPositionSection
              symbol={initialData.symbol}
              position={initialData.position}
              privacyMode={privacyMode}
            />
          )}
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

        {/* Rank History Modal */}
        {rankModalOpen && (
          <RankHistoryModal
            symbol={initialData.symbol}
            companyName={initialData.companyName}
            rankType="filtered"
            onClose={() => setRankModalOpen(false)}
            onOpenChart={() => setChartOpen(true)}
          />
        )}
      </div>
    </div>
  );
}
