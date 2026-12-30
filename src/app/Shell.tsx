'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { active, lock, subscribe } from '@/lib/pulse/tab';
import { paths } from '@/lib/pulse/routes';
import dynamic from 'next/dynamic';
const OwnerShell = dynamic(() => import('./OwnerShell'), { ssr: false });
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const unlocked = useSyncExternalStore(subscribe, active, () => false);
  const pulse = paths.includes(path) || path === '/' || path === '/live';
  useEffect(() => {
    try {
      localStorage.removeItem('alpha-query-cache');
      sessionStorage.removeItem('alpha_verified_view');
    } catch {}
    const back = () => {
      if (active() && paths.includes(location.pathname)) lock();
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  if (pulse) return children;
  if (!unlocked) return null;
  return <OwnerShell>{children}</OwnerShell>;
}
