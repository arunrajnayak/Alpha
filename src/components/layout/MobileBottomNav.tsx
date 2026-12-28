'use client';

import { MarketMoodIcon } from '@/components/market/MarketMood';

import { usePathname } from 'next/navigation';
import NextLink from 'next/link';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faSignal,
  faHeartPulse,
  faChartLine,
  faFilter,
  faBriefcase,
} from '@fortawesome/free-solid-svg-icons';
import { haptic } from '@/lib/mobile';

const navTabs = [
  { name: 'Live', path: '/', icon: faSignal },
  { name: 'Markets', path: '/market', icon: faHeartPulse },
  { name: 'Dashboard', path: '/dashboard', icon: faChartLine },
  { name: 'Screener', path: '/screener', icon: faFilter },
  { name: 'Portfolio', path: '/portfolio', icon: faBriefcase },
];

export default function MobileBottomNav({ privacyPath }: { privacyPath?: string }) {
  const current = usePathname();
  const pathname = privacyPath ?? current;

  const handleTabClick = (path: string) => {
    if (pathname !== path) {
      haptic('light');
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
          const isActive =
            tab.path === '/'
              ? pathname === '/'
              : pathname === tab.path || pathname.startsWith(`${tab.path}/`);

          return (
            <NextLink
              key={tab.path}
              href={tab.path}
              aria-current={isActive ? "page" : undefined}
              prefetch={false}
              onClick={() => handleTabClick(tab.path)}
              className={`flex flex-col items-center justify-center relative py-1 transition-colors duration-150 ${
                isActive
                  ? 'text-primary-text font-semibold'
                  : 'text-muted-foreground hover:text-foreground active:text-subtle'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] bg-primary rounded-full shadow-[0_0_8px_color-mix(in_srgb,_var(--primary)_80%,_transparent)]" />
              )}
              {!privacyPath && tab.path === '/market' ? <MarketMoodIcon className="size-5 mb-1" /> : (
                <FontAwesomeIcon
                  icon={tab.icon}
                  className={`text-base mb-1 transition-transform ${
                    isActive ? 'scale-110 text-primary-text' : ''
                  }`}
                />
              )}
              <span className="text-[11px] leading-tight tracking-tight">
                {tab.name}
              </span>
            </NextLink>
          );
        })}
      </div>
    </nav>
  );
}
