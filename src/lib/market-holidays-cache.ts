/**
 * Market Holidays Cache
 * 
 * Provides efficient caching of market holidays from Upstox API
 * to avoid excessive API calls and improve performance.
 * 
 * Uses both server-side in-memory cache and client-side localStorage.
 */

import { getMarketHolidays, getMarketTimings, getExchangeStatus, hasValidToken, type MarketHoliday, type MarketTiming } from './upstox-client';
import { logger } from '@/lib/logger';
import { resolveSession } from './market-session';
import { istDateParts, todayISTYmd } from '@/lib/tz';

const marketLogger = logger.scope('Market');

// Cache structure
interface HolidaysCache {
    holidays: MarketHoliday[];
    fetchedAt: number;
    year: number;
}

interface TimingsCache {
    timings: MarketTiming[];
    date: string;
    fetchedAt: number;
}

const CACHE_KEY = 'upstox_market_holidays_cache';
const CACHE_KEY_TIMINGS = 'upstox_market_timings_cache';
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

// Server-side in-memory cache (persists across requests in same process)
let serverHolidaysCache: HolidaysCache | null = null;
const serverTimingsCache = new Map<string, TimingsCache>();

/**
 * Get cached holidays or fetch fresh data if cache is expired
 * Uses server-side memory cache + client-side localStorage fallback
 */
async function getCachedHolidays(): Promise<MarketHoliday[]> {
    const currentYear = istDateParts().year;
    const now = Date.now();
    
    // 1. Try server-side in-memory cache first (works on both server and client)
    if (serverHolidaysCache && 
        serverHolidaysCache.year === currentYear && 
        (now - serverHolidaysCache.fetchedAt) < CACHE_DURATION_MS) {
        return serverHolidaysCache.holidays;
    }
    
    // 2. Try client-side localStorage (client-side only)
    if (typeof window !== 'undefined') {
        try {
            const cached = localStorage.getItem(CACHE_KEY);
            if (cached) {
                const cacheData: HolidaysCache = JSON.parse(cached);
                
                // Check if cache is still valid (same year and not expired)
                if (cacheData.year === currentYear && (now - cacheData.fetchedAt) < CACHE_DURATION_MS) {
                    // Populate server cache from localStorage for future calls
                    serverHolidaysCache = cacheData;
                    return cacheData.holidays;
                }
            }
        } catch (error) {
            marketLogger.warn('Failed to read localStorage cache:', error);
        }
    }
    
    // 3. Cache miss or expired - fetch fresh data (only if we have a valid token)
    const tokenAvailable = await hasValidToken();
    if (!tokenAvailable) {
        // No token available - return empty array silently (don't spam logs)
        // The UI will show a login prompt via the connectionError toast
        return [];
    }
    
    try {
        const holidays = await getMarketHolidays();
        
        const cacheData: HolidaysCache = {
            holidays,
            fetchedAt: Date.now(),
            year: currentYear,
        };
        
        // Update server-side cache
        serverHolidaysCache = cacheData;
        
        // Update client-side cache
        if (typeof window !== 'undefined') {
            try {
                localStorage.setItem(CACHE_KEY, JSON.stringify(cacheData));
            } catch (error) {
                marketLogger.warn('Failed to write localStorage cache:', error);
            }
        }
        
        return holidays;
    } catch (error) {
        marketLogger.error('Failed to fetch holidays:', error);
        return [];
    }
}

/**
 * Check if a given date is a market holiday
 * @param date Date object or YYYY-MM-DD string
 * @returns true if market is closed, false if open or unknown
 */
export async function isTradingHoliday(date: Date | string): Promise<boolean> {
    try {
        // Convert date to YYYY-MM-DD format. For Date inputs, use the IST
        // trading-day calendar so a `new Date()` argument resolves to the
        // right Indian session even when the server runs in UTC.
        const dateStr = typeof date === 'string'
            ? date
            : todayISTYmd(date);
        
        const holidays = await getCachedHolidays();
        
        // Find holiday for this date
        const holiday = holidays.find(h => h.date === dateStr);
        
        if (!holiday) {
            return false; // Not a holiday
        }
        
        // Check if NSE is closed (we primarily trade on NSE)
        const nseIsClosed = holiday.closed_exchanges?.includes('NSE') || 
                          holiday.closed_exchanges?.includes('NFO');
        
        // If it's a trading holiday and NSE is closed, return true
        if (holiday.holiday_type === 'TRADING_HOLIDAY' && nseIsClosed) {
            return true;
        }
        
        // If NSE is not in open_exchanges list and it's a trading holiday, assume closed
        if (holiday.holiday_type === 'TRADING_HOLIDAY') {
            const nseIsOpen = holiday.open_exchanges?.some(
                ex => ex.exchange === 'NSE' || ex.exchange === 'NFO'
            );
            return !nseIsOpen;
        }
        
        return false;
    } catch (error) {
        marketLogger.error('Error checking if trading holiday:', error);
        // On error, assume not a holiday (fail safe)
        return false;
    }
}

/**
 * Get the holiday information for today
 * @returns Holiday object if today is a holiday, null otherwise
 */
export async function getTodayHoliday(): Promise<MarketHoliday | null> {
    try {
        const today = todayISTYmd();
        const holidays = await getCachedHolidays();
        return holidays.find(h => h.date === today) || null;
    } catch (error) {
        marketLogger.error('Error getting today\'s holiday:', error);
        return null;
    }
}

/**
 * Get market timings for a specific date (cached)
 * Uses server-side memory cache + client-side localStorage fallback
 * @param date YYYY-MM-DD
 */
export async function getMarketTimingsCached(date: string): Promise<MarketTiming[] | null> {
    const now = Date.now();
    
    // 1. Try server-side in-memory cache first
    const serverCached = serverTimingsCache.get(date);
    if (serverCached && (now - serverCached.fetchedAt) < CACHE_DURATION_MS) {
        return serverCached.timings;
    }
    
    // 2. Try client-side localStorage (client-side only)
    if (typeof window !== 'undefined') {
        try {
            const cached = localStorage.getItem(CACHE_KEY_TIMINGS);
            if (cached) {
                const cacheData: TimingsCache = JSON.parse(cached);
                // Cache is valid for same date and < 24 hours
                if (cacheData.date === date && (now - cacheData.fetchedAt) < CACHE_DURATION_MS) {
                    // Populate server cache from localStorage
                    serverTimingsCache.set(date, cacheData);
                    return cacheData.timings;
                }
            }
        } catch (error) {
            marketLogger.warn('Failed to read localStorage cache:', error);
        }
    }
    
    // 3. Fetch fresh (only if we have a valid token)
    const tokenAvailable = await hasValidToken();
    if (!tokenAvailable) {
        return null;
    }
    
    try {
        const timings = await getMarketTimings(date);
        
        const cacheData: TimingsCache = {
            timings,
            date,
            fetchedAt: Date.now(),
        };
        
        // Update server-side cache
        serverTimingsCache.set(date, cacheData);
        
        // Clean up old entries from server cache (keep only last 7 days)
        if (serverTimingsCache.size > 7) {
            const entries = Array.from(serverTimingsCache.entries());
            entries.sort((a, b) => a[1].fetchedAt - b[1].fetchedAt);
            for (let i = 0; i < entries.length - 7; i++) {
                serverTimingsCache.delete(entries[i][0]);
            }
        }
        
        // Update client-side cache
        if (typeof window !== 'undefined') {
            try {
                localStorage.setItem(CACHE_KEY_TIMINGS, JSON.stringify(cacheData));
            } catch (error) {
                marketLogger.warn('Failed to write localStorage cache:', error);
            }
        }
        
        return timings;
    } catch (error) {
        marketLogger.error('Failed to fetch timings:', error);
        return null;
    }
}

export type MarketStatus = ReturnType<typeof resolveSession>;

export async function getMarketStatus(): Promise<MarketStatus> {
    const today = todayISTYmd();
    const [timings, exchange] = await Promise.all([
        getMarketTimingsCached(today),
        getExchangeStatus('NSE'),
    ]);
    if (!timings?.some(t => t.exchange === 'NSE')) {
        const holiday = await getTodayHoliday();
        const special = holiday?.open_exchanges?.filter(t => t.exchange === 'NSE');
        if (special?.length) return resolveSession(new Date(), special, exchange);
        if (holiday?.holiday_type === 'TRADING_HOLIDAY') return resolveSession(new Date(), [], exchange);
    }
    return resolveSession(new Date(), timings, exchange);
}

export async function getMarketPhase(): Promise<'OPEN' | 'PRE_OPEN' | 'CLOSED'> {
    const session = await getMarketStatus();
    return session.isOpen ? 'OPEN' : session.isPreOpen ? 'PRE_OPEN' : 'CLOSED';
}

/**
 * Clear the holidays cache (useful for testing or manual refresh)
 * Clears both server-side memory cache and client-side localStorage
 */
export function clearHolidaysCache(): void {
    // Clear server-side cache
    serverHolidaysCache = null;
    serverTimingsCache.clear();
    
    // Clear client-side cache
    if (typeof window !== 'undefined') {
        localStorage.removeItem(CACHE_KEY);
        localStorage.removeItem(CACHE_KEY_TIMINGS);
    }
}
