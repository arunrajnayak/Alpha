'use client';

import { MarketMoodIcon } from '@/components/market/MarketMood';
import StockQuickSearch from '@/components/layout/StockQuickSearch';

import { useState, useEffect, useRef } from 'react';
import { checkMarketStatus, type MarketStatusResult } from '@/app/actions/market-status';

import { usePathname } from 'next/navigation';
import NextLink from 'next/link';

import { useRecompute } from '@/context/RecomputeContext';
import { useLiveData } from '@/context/LiveDataContext';
import { LoaderCircle } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { MenuGlyph, ActionGlyph, Selection } from '@/components/ui/Motion';
import { todayISTYmd } from '@/lib/tz';
import Image from 'next/image';
import { haptic } from '@/lib/mobile';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faEye,
  faEyeSlash,
  faFingerprint,
} from '@fortawesome/free-solid-svg-icons';
import { isDestination, menuItems } from './navigation';

function marketLabel({ timings, lastDataDate }: MarketStatusResult, marketOpen: boolean) {
  if (marketOpen) return { marketOpen, statusLabel: 'Live' };
  const today = todayISTYmd();
  const lastClose = Math.max(...timings.map(t => t.end_time));
  if (lastDataDate === today || (timings.length && lastClose < Date.now() && todayISTYmd(new Date(lastClose)) === today)) {
    return { marketOpen, statusLabel: 'Today' };
  }
  const statusLabel = lastDataDate
    ? new Date(lastDataDate + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    : 'No Data';
  return { marketOpen, statusLabel };
}

export default function Header() {
  const pathname = usePathname();
  const { isRecomputing } = useRecompute();
  const { privacyMode, togglePrivacy, isBiometricConfigured } = useLiveData();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [session, setSession] = useState({ marketOpen: false, statusLabel: 'No Data' });
  const { marketOpen, statusLabel } = session;
  const [previousPath, setPreviousPath] = useState(pathname);
  if (previousPath !== pathname) {
    setPreviousPath(pathname);
    setIsMobileMenuOpen(false);
    setSearchOpen(false);
  }

  useEffect(() => {
    let disposed = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    void checkMarketStatus(todayISTYmd()).then(result => {
      if (disposed) return;
      setSession(marketLabel(result, result.isOpen));
      interval = setInterval(() => {
        const now = Date.now();
        const open = result.timings.length
          ? result.timings.some(t => now >= t.start_time && now <= t.end_time)
          : result.isOpen;
        const next = marketLabel(result, open);
        setSession(prev => prev.marketOpen === open && prev.statusLabel === next.statusLabel ? prev : next);
      }, 10_000);
    }).catch(() => {
      // Keep the initial No Data label when offline.
    });
    return () => {
      disposed = true;
      clearInterval(interval);
    };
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

  const menuTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 80rem)');
    const close = () => setIsMobileMenuOpen(false);
    const dismiss = (event: Event) => {
      if (!isMobileMenuOpen && !searchOpen) return;
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      if (searchOpen) setSearchOpen(false);
      else {
        close();
        menuTrigger.current?.focus();
      }
    };
    desktop.addEventListener('change', close);
    window.addEventListener('keydown', dismiss);
    window.addEventListener('alpha:back', dismiss);
    return () => {
      desktop.removeEventListener('change', close);
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('alpha:back', dismiss);
    };
  }, [isMobileMenuOpen, searchOpen]);

  return (
    <>
    <nav className="w-full border-b border-border-subtle sticky top-0 z-50 backdrop-blur-xl bg-gradient-to-r from-card-alt/95 via-muted/95 to-card-alt/95" style={{ paddingTop: 'env(safe-area-inset-top, 0)' }}>
      <div className="page-frame">
        <div className="flex justify-between items-center h-16">
          {/* Brand */}
          <div className="flex-shrink-0 flex items-center gap-3">
             {/* Mobile Menu Button */}
             <IconButton ref={menuTrigger}
                onPress={() => {
                  haptic('light');
                  setIsMobileMenuOpen(!isMobileMenuOpen);
                }}
                className="xl:!hidden p-2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Toggle menu"
                aria-expanded={isMobileMenuOpen}
              >
                <MenuGlyph open={isMobileMenuOpen} />
              </IconButton>

            <NextLink href="/" className="group flex items-center gap-2">
              <Image 
                src="/logo.webp"
                alt="Alpha Logo"
                width={46}
                height={40}
                className="h-8 w-auto md:h-10 object-contain transition-all duration-[var(--motion-panel)]"
                priority
              />
            </NextLink>
          </div>

            <div className="flex items-center gap-4">
              {/* Recomputing Indicator */}
              {isRecomputing && (
                  <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 animate-pulse">
                      <LoaderCircle size={14} className="animate-spin text-primary-text" aria-hidden />
                      <span className="text-xs font-semibold text-primary-text">Syncing...</span>
                  </div>
              )}

              {/* Desktop Navigation Links */}
              <div className="relative hidden xl:flex items-center gap-1">
                {menuItems.map((item) => {
                  const isActive = isDestination(pathname, item.path);
                  return (
                    <NextLink
                      key={item.path}
                      aria-label={item.text}
                      aria-current={isActive ? "page" : undefined}
                      href={item.path}
                      prefetch={false}
                      className={`relative isolate z-10 px-3 py-3.5 rounded-xl text-sm whitespace-nowrap font-medium transition-colors duration-[var(--motion-panel)] flex items-center gap-1.5 ${
                        isActive
                          ? 'text-primary-100 shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {isActive && <Selection id="desktop-navigation" className="inset-x-0 inset-y-1 rounded-xl bg-gradient-to-r from-primary-strong/20 via-brand-secondary/20 to-brand-highlight/20 border border-primary/30 shadow-[0_0_15px_color-mix(in_srgb,_var(--primary)_20%,_transparent)]" />}
                      {item.path === '/' ? (
                        <div className={`relative flex items-center justify-center w-4 h-4 mr-0.5 ${isActive ? 'scale-110' : ''}`}>
                          {marketOpen && <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-positive-text opacity-75"></span>}
                          <span className={`relative inline-flex rounded-full h-2 w-2 ${marketOpen ? 'bg-positive' : 'bg-destructive'}`}></span>
                        </div>
                      ) : item.path === '/market' ? (
                        <MarketMoodIcon className="w-4 h-4" />
                      ) : (
                        <item.icon aria-hidden="true"
                          className={`w-4 h-4 transition-transform duration-[var(--motion-panel)] ${isActive ? 'scale-110 text-primary-text' : 'group-hover:text-foreground'}`}
                        />
                      )}
                      <span className={`${item.path === '/settings' ? 'hidden' : 'block'}`}>
                        {item.path === '/' && !marketOpen ? statusLabel : item.text}
                      </span>
                    </NextLink>
                  );
                })}
            </div>

            {/* Stock Quick Search (Cmd+K) */}
            <IconButton
              type="button"
              onPress={() => {
                haptic('light');
                setSearchOpen(true);
              }}
              className="w-8 h-8 flex items-center justify-center rounded-lg bg-glass-fill hover:bg-highlight/10 text-dim hover:text-foreground border border-transparent transition-all cursor-pointer"
              aria-keyshortcuts="Control+K Meta+K"
              aria-label="Search stock"
            >
              <ActionGlyph name="search" />
            </IconButton>

            {/* Privacy Mode Toggle */}
            <button
              onClick={() => {
                haptic('light');
                togglePrivacy();
              }}
              className={`relative w-8 h-8 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
                privacyMode
                  ? 'bg-brand-highlight/20 text-brand-highlight-light border border-brand-highlight/30'
                  : 'bg-glass-fill hover:bg-highlight/10 text-dim border border-transparent'
              }`}
              title={
                privacyMode
                  ? isBiometricConfigured
                    ? 'Show Values (Touch ID / ⌘I)'
                    : 'Show Values (⌘I)'
                  : 'Hide Values (⌘I)'
              }
            >
              <FontAwesomeIcon icon={privacyMode ? faEyeSlash : faEye} className="w-4 h-4" />
              {privacyMode && isBiometricConfigured && (
                <span
                  className="hidden md:flex absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-card-alt border border-brand-highlight/50 rounded-full items-center justify-center text-[8px] text-brand-highlight-light shadow-sm"
                  title="Protected with Touch ID / Fingerprint"
                >
                  <FontAwesomeIcon icon={faFingerprint} className="w-2 h-2" />
                </span>
              )}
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
        className={`fixed inset-0 bg-overlay/60 backdrop-blur-sm alpha-scrim ${
            isMobileMenuOpen ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={() => setIsMobileMenuOpen(false)}
        aria-hidden="true"
        />

        {/* Drawer */}
        <div 
        aria-label="Navigation drawer" role="navigation"
        className={`fixed top-0 left-0 bottom-0 w-[280px] max-w-full pl-[var(--sal)] bg-card-alt shadow-2xl border-r border-border transform alpha-drawer ${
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
            <div className="flex-1 overflow-y-auto scroll-smooth py-4 px-3 space-y-1">
                    {/* Mobile Sync Indicator inside Drawer */}
                {isRecomputing && (
                    <div className="flex items-center gap-3 px-3 py-3 mb-4 mx-1 rounded-xl bg-primary/10 border border-primary/20 animate-pulse">
                        <LoaderCircle size={16} className="animate-spin text-primary-text" aria-hidden />
                        <span className="text-sm font-semibold text-primary-text">Syncing Data...</span>
                    </div>
                )}

                {menuItems.map((item) => {
                    const isActive = isDestination(pathname, item.path);
                    return (
                        <NextLink
                            key={item.path}
                            aria-current={isActive ? "page" : undefined}
                            href={item.path}
                            prefetch={false}
                            className={`flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium transition-colors duration-[var(--motion-selection)] ${
                                isActive 
                                ? 'bg-primary-strong/20 text-primary-100 border border-primary/20 shadow-[0_0_15px_color-mix(in_srgb,_var(--primary)_10%,_transparent)]'
                                : 'text-muted-foreground hover:bg-glass-fill hover:text-foreground'
                            }`}
                            onClick={() => {
                              haptic('light');
                              setIsMobileMenuOpen(false);
                            }}
                        >
                            {item.path === '/' ? (
                                <div className={`relative flex items-center justify-center w-5 h-5 ${isActive ? 'scale-110' : ''}`}>
                                    {marketOpen && <span className="animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full bg-positive-text opacity-75"></span>}
                                    <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${marketOpen ? 'bg-positive' : 'bg-destructive'}`}></span>
                                </div>
                            ) : item.path === '/market' ? (
                                <MarketMoodIcon className="w-5 h-5" />
                            ) : (
                                <item.icon aria-hidden="true"
                                    className={`w-5 h-5 ${isActive ? 'text-primary-text' : 'text-dim'}`}
                                />
                            )}
                            {item.path === '/' && !marketOpen ? statusLabel : item.text}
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
                  className={`w-8 h-8 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
                    privacyMode
                      ? 'bg-brand-highlight/20 text-brand-highlight-light border border-brand-highlight/30'
                      : 'bg-glass-fill text-dim border border-transparent'
                  }`}
                  title={privacyMode ? 'Show Values' : 'Hide Values'}
                >
                  <FontAwesomeIcon icon={privacyMode ? faEyeSlash : faEye} className="w-4 h-4" />
                </button>
            </div>
        </div>
        </div>
    </div>

    <StockQuickSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
