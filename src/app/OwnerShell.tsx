'use client';
import { Providers } from './providers';
import Header from '@/components/layout/Header';
import OfflineBanner from '@/components/layout/OfflineBanner';
import DynamicTitle from '@/components/layout/DynamicTitle';
import MobileAppHandler from '@/components/layout/MobileAppHandler';
import MobileBottomNav from '@/components/layout/MobileBottomNav';
import PullToRefresh from '@/components/layout/PullToRefresh';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Analytics } from '@vercel/analytics/react';

export default function OwnerShell({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <MobileAppHandler />
      <DynamicTitle />
      <div className="flex flex-col h-dvh overflow-hidden">
        <Header />
        {/* Offline banner: shown when device has no network (Capacitor Network plugin) */}
        <OfflineBanner />
        <div className="page-scroll scroll-smooth">
          <PullToRefresh>
            <main className="page-frame py-[var(--gutter)]">{children}</main>
          </PullToRefresh>
        </div>
        {/* Mobile bottom tab navigation */}
        <MobileBottomNav />
      </div>
      {process.env.NEXT_PUBLIC_VERCEL_ENV && (
        <>
          <SpeedInsights />
          <Analytics />
        </>
      )}
    </Providers>
  );
}
