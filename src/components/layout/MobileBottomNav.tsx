'use client';

import { MarketMoodIcon } from '@/components/market/MarketMood';

import { motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import NextLink from 'next/link';
import { navTabs, matchesRoute, type NavigationProps } from './navigation';
import { haptic } from '@/lib/mobile';

export default function MobileBottomNav({ activePath, onNavigate }: NavigationProps) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-canvas/98 border-t border-muted/80 transition-colors select-none"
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
              onNavigate={() => {
                if (!isCurrent) haptic('light');
                onNavigate(tab.path);
              }}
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
