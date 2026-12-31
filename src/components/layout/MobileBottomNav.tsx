'use client';

import { MarketMoodIcon } from '@/components/market/MarketMood';

import { useState } from 'react';
import { motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import NextLink from 'next/link';
import { navTabs, matchesRoute } from './navigation';
import { haptic } from '@/lib/mobile';

export default function MobileBottomNav() {
  const pathname = usePathname();
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  const activePath = pending && pending.from === pathname ? pending.to : pathname;

  const handleTabClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (pathname !== path) {
      haptic('light');
      setPending({ from: pathname, to: path });
    }
  };

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-canvas/92 backdrop-blur-xl border-t border-muted/80 transition-all select-none"
      style={{
        paddingLeft: 'var(--sal)',
        paddingRight: 'var(--sar)',
        paddingBottom: 'calc(var(--sab) + var(--tab-inset))',
      }}
    >
      <div className="grid grid-cols-5 h-[var(--tab-height)] max-w-lg mx-auto">
        {navTabs.map((tab) => {
          const isActive = matchesRoute(activePath, tab.path);
          const isCurrent = matchesRoute(pathname, tab.path);

          return (
            <NextLink
              key={tab.path}
              href={tab.path}
              aria-current={isCurrent ? "page" : undefined}
              prefetch={false}
              onClick={(e) => handleTabClick(e, tab.path)}
              className={`flex flex-col items-center justify-center relative py-1 transition-colors duration-150 ${
                isActive
                  ? 'text-primary-text font-semibold'
                  : 'text-muted-foreground hover:text-foreground active:text-subtle'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-bottom-nav-indicator"
                  aria-hidden="true"
                  transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] bg-primary rounded-full shadow-[0_0_8px_color-mix(in_srgb,_var(--primary)_80%,_transparent)]"
                />
              )}
              {tab.path === '/market' ? <MarketMoodIcon className="size-4 mb-1" /> : (
                (() => {
                  const TabIcon = tab.icon;
                  return (
                    <TabIcon
                      aria-hidden
                      className={`size-4 mb-1 transition-transform ${
                        isActive ? '-translate-y-0.5 scale-110 text-primary-text' : ''
                      }`}
                    />
                  );
                })()
              )}
              <span className="text-[11px] leading-tight tracking-tight">
                {tab.text}
              </span>
            </NextLink>
          );
        })}
      </div>
    </nav>
  );
}
