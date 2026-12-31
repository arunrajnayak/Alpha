'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { setupBackButton, onAppResume } from '@/lib/mobile';

/**
 * MobileAppHandler
 *
 * Client-only component mounted once in RootLayout.
 * Handles Android hardware back button events and app resume events
 * when running inside Capacitor.
 */
export default function MobileAppHandler() {
  const router = useRouter();

  useEffect(() => {
    let disposed = false;
    let cleanupBack: (() => void) | undefined;
    let cleanupResume: (() => void) | undefined;

    setupBackButton().then((cleanup) => {
      if (disposed) return cleanup();
      cleanupBack = cleanup;
    });

    onAppResume(() => {
      // Re-synchronize route state when app comes to foreground
      router.refresh();
    }).then((cleanup) => {
      if (disposed) return cleanup();
      cleanupResume = cleanup;
    });

    return () => {
      disposed = true;
      cleanupBack?.();
      cleanupResume?.();
    };
  }, [router]);

  return null;
}
