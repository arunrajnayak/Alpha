'use client';

import { Share2 } from 'lucide-react';
import { usePhoneLayout } from '@/hooks/usePhoneLayout';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLiveData } from '@/context/LiveDataContext';
import type { LiveDashboardData } from '@/app/actions/live';
import { formatNumber } from '@/lib/format';
import { motion, MotionConfig, type Variants } from 'motion/react';
import dynamic from 'next/dynamic';
import LiveLayout, { liveGrid, LiveChartPlaceholder } from '@/components/live/LiveLayout';
import { PendingDynamics } from '@/components/live/DynamicsFrame';
import LiveLoading from '@/components/live/LiveLoading';
import LiveHeader from '@/components/live/LiveHeader';
import LiveStatsCards from '@/components/live/LiveStatsCards';
import LiveMovers from '@/components/live/LiveMovers';
import PerformanceRank from '@/components/live/PerformanceRank';
import { saveOrShareImage, haptic, hapticNotification } from '@/lib/mobile';
import { AlphaModal } from '@/components/ui/AlphaModal';
import { notify } from '@/components/ui/toast';
import { Button } from '@heroui/react';

import InViewChart from '@/components/ui/InViewChart';

const IntradayPnLChart = dynamic(() => import('@/components/live/IntradayPnLChart'), { ssr: false });

const LiveStockDynamicsTable = dynamic(() => import('@/components/live/LiveStockDynamicsTable'), {
  loading: () => <PendingDynamics />,
});

const PortfolioHeatmap = dynamic(() => import('@/components/portfolio/PortfolioHeatmap'), {
  loading: () => <LiveChartPlaceholder />,
  ssr: false
});

const viewportConfig = {
  once: true,
  amount: 0.1,
  margin: '0px 0px -40px 0px',
};

interface LivePageClientProps {
  initialData?: LiveDashboardData | null;
}

export default function LivePageClient({ initialData = null }: LivePageClientProps) {
  const {
    data: liveContextData,
    loading: liveContextLoading,
    lastRefreshed,
    refresh: fetchData,
    initialize,
    hasAnimatedInitial,
    setHasAnimatedInitial,
    connectionError,
    pnlHistory,
    privacyMode,
  } = useLiveData();

  const data = liveContextData || initialData || null;
  const history = liveContextData ? pnlHistory : initialData?.pnlHistory ?? pnlHistory;
  const loading = liveContextLoading && !data;

  // Memoize heatmap data structure so that PortfolioHeatmap memoization
  // is not invalidated by new object references on every render
  const holdingsList = data?.allHoldings;
  const heatmapData = useMemo(() => {
    if (!holdingsList || holdingsList.length === 0) return { allHoldings: [] };
    return {
      allHoldings: holdingsList.map((h) => ({
        ...h,
        formattedValue: formatNumber(h.currentValue, 0, 0),
      })),
    };
  }, [holdingsList]);

  useEffect(() => {
    initialize({ bootstrapData: initialData });
  }, [initialize, initialData]);

  // Use Upstox API-driven market status from server instead of hardcoded hours
  const marketOpen = data?.marketStatus === 'OPEN';
  const [downloading, setDownloading] = useState(false);
  const isMobile = usePhoneLayout();
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // When downloading snapshot, collapse animations to duration 0 and clear staggers
  const containerVariants: Variants = useMemo(() => ({
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: downloading
        ? { duration: 0, staggerChildren: 0 }
        : { staggerChildren: 0.035, duration: 0 }
    }
  }), [downloading]);

  const itemVariants: Variants = useMemo(() => ({
    hidden: { opacity: 0, y: 6 },
    visible: {
      opacity: 1,
      y: 0,
      transition: downloading
        ? { duration: 0 }
        : { duration: 0.18, ease: "easeOut" as const }
    }
  }), [downloading]);

  const handleDownloadSnapshot = useCallback(async () => {
    setDownloading(true);
    haptic('light');
    try {
      await Promise.all([
        import('@/components/live/IntradayPnLChart'),
        import('@/components/portfolio/PortfolioHeatmap'),
      ]);
      // 1. Wait for React to flush state updates to DOM
      await new Promise((resolve) => setTimeout(resolve, 150));

      // 2. Wait for web fonts to be fully loaded (with 1.5s timeout safety)
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }

      // 3. Double requestAnimationFrame to ensure browser has recalculated styles & painted
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });

      const element = document.getElementById('live-dashboard-content');
      const marketOverview = document.getElementById('market-overview');
      if (element) {
        const { toPng } = await import('html-to-image');
        // Exclude the market overview from the exported layout
        if (marketOverview) marketOverview.style.display = 'none';
        const contentHeight = element.scrollHeight;
        const contentWidth = element.scrollWidth;

        const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2;
        // Guarantee high-definition resolution: at least 2x on desktop, 3x on mobile
        const exportPixelRatio = isMobile
          ? 3
          : Math.min(Math.max(dpr, 2), 2.5);

        const captureOptions = {
          cacheBust: true,
          pixelRatio: exportPixelRatio,
          height: contentHeight,
          width: contentWidth,
          backgroundColor: 'var(--card-alt)',
          filter: (node: Node) => {
            if (node instanceof HTMLElement) {
              if (node.id === 'market-overview' || node.id === 'intraday-dynamics') {
                return false;
              }
              if (node.classList?.contains('snapshot-hide')) {
                return false;
              }
            }
            return true;
          },
        };

        let dataUrl: string;
        try {
          dataUrl = await toPng(element, captureOptions);
        } catch (captureErr) {
          console.warn('Initial toPng failed, retrying with skipFonts: true', captureErr);
          dataUrl = await toPng(element, { ...captureOptions, skipFonts: true });
        }

        if (marketOverview) marketOverview.style.display = '';

        const fileName = `market-dashboard-${new Date().toISOString().split('T')[0]}.png`;
        const result = await saveOrShareImage(dataUrl, fileName, 'Alpha Market Dashboard');

        if (result.success) {
          if (result.method === 'capacitor-share') {
            hapticNotification('success');
            notify.success('Dashboard snapshot shared successfully!');
          }
        } else if (result.method === 'preview') {
          setPreviewImage(dataUrl);
        } else {
          notify.error(result.error || 'Failed to save snapshot');
        }
      }
    } catch (err) {
      console.error('Failed to capture snapshot:', err);
      hapticNotification('error');
      notify.error('Failed to capture snapshot. Please try again.');
    } finally {
      const marketOverview = document.getElementById('market-overview');
      if (marketOverview) marketOverview.style.display = '';
      setDownloading(false);
    }
  }, [isMobile]);

  if (loading && !data) return <LiveLoading />;

  if (!data) {
    if (connectionError) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
                <div className="bg-destructive/10 text-loss p-4 rounded-2xl border border-destructive/20 max-w-md">
                    <h3 className="font-semibold text-lg mb-2">Connection Error</h3>
                    <p className="text-sm opacity-90 mb-4">{connectionError.message}</p>
                    <button 
                        onClick={() => { window.location.reload(); }}
                        className="px-4 py-2 bg-highlight/10 hover:bg-highlight/20 rounded-lg text-sm font-medium transition-colors"
                    >
                        Reload Page
                    </button>
                </div>
            </div>
        );
    }
    return null; 
  }

  return (
    <MotionConfig
      reducedMotion={downloading ? "always" : "never"}
      transition={downloading ? { duration: 0 } : undefined}
    >
      <LiveLayout downloading={downloading} sections={{
        header: <LiveHeader
            marketOpen={marketOpen}
            lastRefreshed={lastRefreshed}
            loading={loading}
            downloading={downloading}
            onRefresh={fetchData}
            onDownloadSnapshot={handleDownloadSnapshot}
            itemVariants={itemVariants}
            marketStatus={data.marketStatus}
            dataDate={data.dataDate}
        />,
        stats: <LiveStatsCards
            data={data}
            hasAnimatedInitial={hasAnimatedInitial}
            setHasAnimatedInitial={setHasAnimatedInitial}
            downloading={downloading}
            privacyMode={privacyMode}
        />,
        intraday: history.length >= 2 ? <InViewChart minHeight="var(--slot-height)" fallback={<LiveChartPlaceholder />} margin="40px" forceVisible={downloading}>
          <IntradayPnLChart
            data={history}
            itemVariants={itemVariants}
            downloading={downloading}
          />
        </InViewChart> : null,
        heatmap: data.allHoldings?.length ? <motion.div
            variants={itemVariants}
            initial="hidden"
            whileInView="visible"
            viewport={viewportConfig}
            animate={downloading ? "visible" : undefined}
            data-motion-section
          >
            <InViewChart minHeight="var(--slot-height)" fallback={<LiveChartPlaceholder />} margin="40px" forceVisible={downloading}>
              <PortfolioHeatmap
                data={heatmapData}
                isMobile={isMobile}
                privacyMode={privacyMode}
                downloading={downloading}
              />
            </InViewChart>
          </motion.div> : null,
        dynamics: data.allHoldings?.length ? <InViewChart minHeight="var(--slot-height)" fallback={<PendingDynamics />} className={downloading ? 'hidden' : ''}>
            <LiveStockDynamicsTable
              id="intraday-dynamics"
              holdings={data.allHoldings}
              marketStatus={data.marketStatus}
              downloading={downloading}
              itemVariants={itemVariants}
            /></InViewChart> : null,
        rankings: <motion.div
          className={liveGrid}
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={viewportConfig}
          animate={downloading ? "visible" : undefined}
          data-motion-section
          style={{
            contentVisibility: downloading ? 'visible' : 'auto',
            containIntrinsicSize: 'auto 420px',
          }}
        >
            <LiveMovers key={String(privacyMode)}
                topGainers={data.topGainers}
                topLosers={data.topLosers}
                privacyMode={privacyMode}
                itemVariants={itemVariants}
                downloading={downloading}
            />
            <PerformanceRank
                dayGainPercent={data.dayGainPercent}
                indices={data.indices}
                itemVariants={itemVariants}
                downloading={downloading}
            />
        </motion.div>,
      }} />

      <style jsx global>{`
        .snapshot-capturing [data-motion-section],
        .snapshot-capturing [data-motion-item] {
          opacity: 1 !important;
          transform: none !important;
          transition: none !important;
          animation: none !important;
        }
        .snapshot-capturing * {
          animation-play-state: paused !important;
          transition-duration: 0s !important;
        }
        .snapshot-capturing #intraday-dynamics {
          display: none !important;
        }
        .snapshot-capturing .snapshot-hide {
          opacity: 0 !important;
          visibility: hidden !important;
        }
      `}</style>

      {/* Snapshot Preview Dialog (Fallback / Mobile View) */}
      <AlphaModal
        open={!!previewImage}
        onClose={() => setPreviewImage(null)}
        title="Dashboard Snapshot"
        size="lg"
        maxWidthClass="max-w-3xl"
        footer={
          previewImage && (
            <>
              <Button variant="secondary" onPress={() => setPreviewImage(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                onPress={async () => {
                  const fileName = `market-dashboard-${new Date().toISOString().split('T')[0]}.png`;
                  await saveOrShareImage(previewImage, fileName, 'Alpha Market Dashboard');
                }}
              >
                <Share2 className="size-4" />
                <span>Share / Save</span>
              </Button>
            </>
          )
        }
      >
        {previewImage && (
          <div className="flex flex-col items-center gap-3">
            <div className="w-full max-h-[60vh] overflow-auto rounded-xl border border-border bg-inset flex items-center justify-center p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewImage}
                alt="Dashboard Snapshot"
                className="max-w-full h-auto object-contain rounded-lg shadow-lg"
              />
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Tip: Long-press the image to save or share it directly to your photos or messaging apps.
            </p>
          </div>
        )}
      </AlphaModal>
    </MotionConfig>
  );
}
