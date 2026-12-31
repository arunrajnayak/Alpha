'use client';

import { MarketMoodIcon } from '@/components/market/MarketMood';
import StockQuickSearch from '@/components/layout/StockQuickSearch';

import { useState, useEffect, useTransition } from 'react';
import { motion } from 'motion/react';
import { checkMarketStatus } from '@/app/actions/market-status';

import { usePathname } from 'next/navigation';
import NextLink from 'next/link';

import { useRecompute } from '@/context/RecomputeContext';
import { useLiveData } from '@/context/LiveDataContext';
import { Spinner } from '@heroui/react';
import Image from 'next/image';
import { haptic } from '@/lib/mobile';
import { Eye, EyeOff, Search } from 'lucide-react';
import { menuItems, matchesRoute } from './navigation';
import { timings } from '@/lib/ui-motion';

function MenuGlyph({ open }: { open: boolean }) {
  const transition = { duration: timings.panel, ease: 'easeOut' as const };
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeWidth="2">
      <motion.path initial={false} animate={{ d: open ? 'M5 5L19 19' : 'M3 6L21 6' }} transition={transition} />
      <motion.path d="M3 12L21 12" initial={false} animate={{ opacity: open ? 0 : 1 }} transition={transition} />
      <motion.path initial={false} animate={{ d: open ? 'M5 19L19 5' : 'M3 18L21 18' }} transition={transition} />
    </svg>
  );
}

export default function Header() {
  const pathname = usePathname();
  const { isRecomputing } = useRecompute();
  const { privacyMode, togglePrivacy } = useLiveData();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [timings, setTimings] = useState<{ start_time: number, end_time: number }[]>([]);
  const [lastDataDate, setLastDataDate] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    // Deferred fetch - doesn't block initial paint
    startTransition(() => {
      const checkServerStatus = async () => {
          const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          const dateStr = `${year}-${month}-${day}`;

          const result = await checkMarketStatus(dateStr);
          setTimings(result.timings);
          setMarketOpen(result.isOpen);
          setLastDataDate(result.lastDataDate);
      };
      checkServerStatus();
    });

    // Ticker
    const interval = setInterval(() => {
        setTimings(prevTimings => {
            if (prevTimings.length > 0) {
                const now = Date.now();
                const isOpen = prevTimings.some(t => now >= t.start_time && now <= t.end_time);
                setMarketOpen(isOpen);
            }
            return prevTimings;
        });
    }, 10000); // Check every 10s

    return () => clearInterval(interval);
  }, []);

  // Global Cmd+K / Ctrl+K stock search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [now] = useState(() => Date.now());

  const getStatusLabel = () => {
     if (marketOpen) return 'Live';

     // If Upstox timings show market traded today and has closed, it's "Today"
     if (timings.length > 0 && timings.every(t => t.end_time < now)) {
         // Verify timings are from today (prevent stale timings across midnight)
         const latestEnd = new Date(Math.max(...timings.map(t => t.end_time)));
         const latestEndIST = new Date(latestEnd.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
         const todayCheck = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
         if (latestEndIST.getDate() === todayCheck.getDate() &&
             latestEndIST.getMonth() === todayCheck.getMonth() &&
             latestEndIST.getFullYear() === todayCheck.getFullYear()) {
             return 'Today';
         }
     }

     if (!lastDataDate) return 'No Data';

     const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
     const year = d.getFullYear();
     const month = String(d.getMonth() + 1).padStart(2, '0');
     const day = String(d.getDate()).padStart(2, '0');
     const todayStr = `${year}-${month}-${day}`;

     if (lastDataDate === todayStr) return 'Today';

     // Format with weekday for clarity — avoids ambiguous "Yesterday" when market is closed
     const dateObj = new Date(lastDataDate + 'T12:00:00');
     return dateObj.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  
  const statusLabel = getStatusLabel();

  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  const [lastPathname, setLastPathname] = useState(pathname);
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setIsMobileMenuOpen(false);
  }
  const activePath = pending && pending.from === pathname ? pending.to : pathname;

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (path !== pathname) {
      setPending({ from: pathname, to: path });
    }
  };

  return (
    <>
    <nav className="w-full border-b border-border-subtle sticky top-0 z-50 backdrop-blur-xl bg-gradient-to-r from-card-alt/95 via-muted/95 to-card-alt/95" style={{ paddingTop: 'env(safe-area-inset-top, 0)' }}>
      <div className="page-frame">
        <div className="flex justify-between items-center h-16">
          {/* Brand */}
          <div className="flex-shrink-0 flex items-center gap-3">
             {/* Mobile Menu Button */}
             <button
                onClick={() => {
                  haptic('light');
                  setIsMobileMenuOpen(!isMobileMenuOpen);
                }}
                className="xl:hidden p-2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Toggle menu"
                aria-expanded={isMobileMenuOpen}
              >
                <MenuGlyph open={isMobileMenuOpen} />
              </button>

            <NextLink href="/" className="group flex items-center gap-2">
              <Image 
                src="/logo.webp"
                alt="Alpha Logo"
                width={46}
                height={40}
                className="h-8 w-auto md:h-10 object-contain transition-all duration-300"
                priority
              />
            </NextLink>
          </div>

            <div className="flex items-center gap-2 2xl:gap-4">
              {/* Recomputing Indicator */}
              {isRecomputing && (
                  <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 animate-pulse">
                      <Spinner size="sm" className="text-primary-text" />
                      <span className="xl:max-2xl:sr-only text-sm font-semibold text-primary-text">Syncing...</span>
                  </div>
              )}

              {/* Desktop Navigation Links */}
              <div className="relative hidden xl:flex items-center gap-1">
                {menuItems.map((item) => {
                  const isActive = matchesRoute(activePath, item.path);
                  const isCurrent = matchesRoute(pathname, item.path);
                  return (
                    <NextLink
                      key={item.path}
                      aria-label={item.text}
                      aria-current={isCurrent ? "page" : undefined}
                      href={item.path}
                      prefetch={false}
                      onClick={(e) => handleNavClick(e, item.path)}
                      className={`relative z-10 px-2 2xl:px-3 py-3 rounded-xl text-[15px] whitespace-nowrap font-medium transition-colors duration-200 flex items-center gap-1.5 ${
                        isActive
                          ? 'text-primary-100'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="header-nav-pill"
                          aria-hidden="true"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-y-1 inset-x-0 rounded-xl bg-gradient-to-r from-primary-strong/20 via-brand-secondary/20 to-brand-highlight/20 border border-primary/30 shadow-[0_0_15px_color-mix(in_srgb,_var(--primary)_20%,_transparent)] pointer-events-none"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1.5">
                        {item.path === '/' ? (
                          <div className={`relative flex items-center justify-center size-4 transition-transform duration-200 ${isActive ? 'scale-110' : ''}`}>
                            {marketOpen && <span className="animate-ping absolute inline-flex size-2.5 rounded-full bg-positive-text opacity-75"></span>}
                            <span className={`relative inline-flex rounded-full size-2.5 ${marketOpen ? 'bg-positive' : 'bg-destructive'}`}></span>
                          </div>
                        ) : item.path === '/market' ? (
                          <MarketMoodIcon className="size-4!" />
                        ) : (() => {
                          const NavIcon = item.icon;
                          return (
                            <NavIcon
                              aria-hidden
                              className={`size-4 transition-transform duration-200 ${isActive ? 'scale-110 text-primary-text' : 'group-hover:text-foreground'}`}
                            />
                          );
                        })()}
                        <span className={`${item.path === '/settings' ? 'hidden' : 'block'}`}>
                          {item.path === '/' && !marketOpen ? statusLabel : item.text}
                        </span>
                      </span>
                    </NextLink>
                  );
                })}
            </div>

            {/* Stock Quick Search (Cmd+K) */}
            <button
              type="button"
              onClick={() => {
                haptic('light');
                setSearchOpen(true);
              }}
              className="alpha-icon flex items-center justify-center rounded-lg bg-glass-fill hover:bg-highlight/10 text-dim hover:text-foreground border border-transparent transition-all cursor-pointer"
              title="Search stock (⌘K)"
              aria-label="Search stock"
            >
              <Search className="size-4" aria-hidden />
            </button>

            {/* Privacy Mode Toggle */}
            <button
              onClick={() => {
                haptic('light');
                togglePrivacy();
              }}
              className={`relative alpha-icon flex items-center justify-center rounded-lg transition-all cursor-pointer ${
                privacyMode
                  ? 'bg-brand-highlight/20 text-brand-highlight-light border border-brand-highlight/30'
                  : 'bg-glass-fill hover:bg-highlight/10 text-dim border border-transparent'
              }`}
              title={privacyMode ? 'Show Values (⌘I)' : 'Hide Values (⌘I)'}
            >
              {privacyMode ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </div>
      </div>
      
      {/* Subtle gradient border at bottom */}
      <div className="h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
    </nav>

    {/* Mobile Menu Overlay & Drawer - OUTSIDE nav to avoid backdrop-blur containment issues */}
    <div inert={!isMobileMenuOpen} className={`xl:hidden relative z-[100] ${isMobileMenuOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}>
        {/* Backdrop */}
        <div 
        className={`fixed inset-0 bg-overlay/60 backdrop-blur-sm transition-opacity duration-300 ${
            isMobileMenuOpen ? 'opacity-100' : 'opacity-0'
        }`}
        data-back-dismiss={isMobileMenuOpen || undefined}
        onClick={() => setIsMobileMenuOpen(false)}
        aria-hidden="true"
        />

        {/* Drawer */}
        <div 
        className={`fixed top-0 left-0 bottom-0 w-[280px] max-w-full pl-[var(--sal)] bg-card-alt shadow-2xl border-r border-border transform transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0)' }}
        >
        <div className="flex flex-col h-full">
            {/* Drawer Header */}
            <div className="h-16 flex items-center px-6 border-b border-border-subtle">
                <NextLink href="/" className="flex items-center gap-3" onClick={() => setIsMobileMenuOpen(false)}>
                    <Image 
                        src="/logo.webp"
                        alt="Alpha Logo"
                        width={40}
                        height={34}
                        className="h-8 w-auto object-contain"
                    />
                    <span className="text-lg font-bold text-foreground tracking-wide">Alpha</span>
                </NextLink>
            </div>

            {/* Drawer Items */}
            <div className="flex-1 overflow-y-auto scroll-fade-y scroll-fade-[20px] scroll-smooth py-4 px-3 space-y-1">
                    {/* Mobile Sync Indicator inside Drawer */}
                {isRecomputing && (
                    <div className="flex items-center gap-3 px-3 py-3 mb-4 mx-1 rounded-xl bg-primary/10 border border-primary/20 animate-pulse">
                        <Spinner size="sm" className="text-primary-text" />
                        <span className="text-sm font-semibold text-primary-text">Syncing Data...</span>
                    </div>
                )}

                {menuItems.map((item) => {
                    const isActive = matchesRoute(activePath, item.path);
                    const isCurrent = matchesRoute(pathname, item.path);
                    return (
                        <NextLink
                            key={item.path}
                            href={item.path}
                            aria-current={isCurrent ? "page" : undefined}
                            prefetch={false}
                            className={`relative flex items-center gap-3 px-4 py-3 rounded-xl text-[15px] font-medium transition-colors duration-200 ${
                                isActive 
                                ? 'text-primary-100'
                                : 'text-muted-foreground hover:bg-glass-fill hover:text-foreground'
                            }`}
                            onClick={(e) => {
                              haptic('light');
                              handleNavClick(e, item.path);
                              setIsMobileMenuOpen(false);
                            }}
                        >
                            {isActive && (
                              <motion.span
                                layoutId="header-drawer-pill"
                                aria-hidden="true"
                                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                                className="absolute inset-0 rounded-xl bg-primary-strong/20 border border-primary/20 shadow-[0_0_15px_color-mix(in_srgb,_var(--primary)_10%,_transparent)] pointer-events-none"
                              />
                            )}
                            <span className="relative z-10 flex items-center gap-3">
                              {item.path === '/' ? (
                                  <div className={`relative flex items-center justify-center size-4 ${isActive ? 'scale-110' : ''}`}>
                                      {marketOpen && <span className="animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full bg-positive-text opacity-75"></span>}
                                      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${marketOpen ? 'bg-positive' : 'bg-destructive'}`}></span>
                                  </div>
                              ) : item.path === '/market' ? (
                                  <MarketMoodIcon className="size-4" />
                              ) : (() => {
                                  const NavIcon = item.icon;
                                  return (
                                    <NavIcon
                                      aria-hidden
                                      className={`size-4 ${isActive ? 'text-primary-text' : 'text-dim'}`}
                                    />
                                  );
                              })()}
                              {item.path === '/' && !marketOpen ? statusLabel : item.text}
                            </span>
                        </NextLink>
                    );
                })}
            </div>
            
            {/* Drawer Footer */}
            <div className="p-4 border-t border-border-subtle bg-overlay/20 flex items-center justify-between safe-bottom">
                <div className="text-xs text-disabled">
                    &copy; 2026 Alpha Portfolio
                </div>
                <button
                  onClick={() => {
                    haptic('light');
                    togglePrivacy();
                  }}
                  className={`alpha-icon flex items-center justify-center rounded-lg transition-all cursor-pointer ${
                    privacyMode
                      ? 'bg-brand-highlight/20 text-brand-highlight-light border border-brand-highlight/30'
                      : 'bg-glass-fill text-dim border border-transparent'
                  }`}
                  title={privacyMode ? 'Show Values' : 'Hide Values'}
                >
                  {privacyMode ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
            </div>
        </div>
        </div>
    </div>

    <StockQuickSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
