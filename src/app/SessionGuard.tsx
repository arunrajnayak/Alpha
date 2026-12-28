'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { clearPrivateData, lockPortfolio } from '@/lib/biometrics';

export default function SessionGuard({ expires, children }: { expires: number, children: ReactNode }) {
  const [locking, setLocking] = useState(false);
  useEffect(() => {
    const lock = () => setLocking(true);
    window.addEventListener('alpha:lock', lock);
    const leave = () => {
      document.body.style.visibility = 'hidden';
      clearPrivateData();
      location.replace('/unlock');
    };
    const timer = window.setTimeout(leave, Math.max(0, expires - Date.now()));
    const changed = (event: StorageEvent) => { if (event.key === 'alpha-lock') leave(); };
    const resume = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    const check = () => { if (Date.now() >= expires) leave(); };
    window.addEventListener('storage', changed);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('alpha:lock', lock);
      clearTimeout(timer);
      window.removeEventListener('storage', changed);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', check);
    };
  }, [expires]);
  useEffect(() => {
    if (locking) void lockPortfolio().catch(() => setLocking(false));
  }, [locking]);
  return locking ? <main className="grid h-dvh place-items-center">Locking…</main> : children;
}
