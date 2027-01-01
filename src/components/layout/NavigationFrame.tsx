'use client';

import { startTransition, useOptimistic, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Skeleton from '@/components/ui/Skeleton';
import Header from './Header';
import MobileBottomNav from './MobileBottomNav';
import OfflineBanner from './OfflineBanner';
import PullToRefresh from './PullToRefresh';
import { menuItems } from './navigation';

export default function NavigationFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [activePath, select] = useOptimistic(pathname);
  const pending = activePath !== pathname && menuItems.find(item => item.path === activePath);

  // Share the Link transition so a cancelled navigation or Back can't leave a stale selection.
  function onNavigate(path: string) {
    startTransition(() => select(path));
  }

  return (
    <div className="flex flex-col h-dvh overflow-hidden">
      <Header activePath={activePath} onNavigate={onNavigate} />
      <OfflineBanner />
      <div className="page-scroll">
        <PullToRefresh>
          <main className="page-frame pt-[var(--title-gap)] pb-[var(--gutter)]">
            {/* Cover the first round trip when the route's loading.tsx isn't prefetched yet. */}
            {pending && (
              <div className="page-stack" role="status">
                <h1 className="page-title">
                  <span className="sr-only">Loading </span>
                  <span className="gradient-text">{pending.text}</span>
                </h1>
                <Skeleton className="h-36 rounded-xl" />
                <Skeleton className="h-64 rounded-xl" />
              </div>
            )}
            <div hidden={!!pending}>{children}</div>
          </main>
        </PullToRefresh>
      </div>
      <MobileBottomNav activePath={activePath} onNavigate={onNavigate} />
    </div>
  );
}
