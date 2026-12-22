'use server';

import { prisma } from '@/lib/db';
import { getHistoricalCandles, getIntradayCandles } from '@/lib/upstox-client';
import { getInstrumentKey, getFullQuotes, getOHLC } from '@/lib/upstox';
import type { CandleData, TradeMarker, ChartInterval } from '@/lib/chart-types';
import { todayISTYmd, istDayOfWeek, istTimeParts } from '@/lib/tz';
import { isTradingHoliday } from '@/lib/market-holidays-cache';
import { isMarketOpenAsync } from '@/lib/market-hours-server';
import { getCachedChartData, setCachedChartData, getCandleCacheTTL } from '@/lib/chart-cache';
import { logger } from '@/lib/logger';

const chartLogger = logger.scope('Chart');

/**
 * Resolve whether an OHLC quote timestamp belongs to today's IST trading session.
 */
function checkIsTodaySession(ohlcDate: string | null, todayStr: string, isHoliday: boolean): boolean {
    if (ohlcDate) return ohlcDate === todayStr;
    const now = new Date();
    const isWeekend = [0, 6].includes(istDayOfWeek(now));
    const { hour, minute } = istTimeParts(now);
    const isPreMarket = hour * 60 + minute < 9 * 60 + 15;
    return !isWeekend && !isPreMarket && !isHoliday;
}

/**
 * Fetch historical OHLCV candles from Upstox with in-memory TTL caching.
 * Does NOT merge today's live quote — callers handle live bar merging to avoid duplicate quote calls.
 */
async function fetchCachedBaseCandles(
    symbol: string,
    instrumentKey: string,
    interval: ChartInterval,
    fromDate: string,
    toDate: string
): Promise<CandleData[]> {
    const todayStr = todayISTYmd();
    const cacheKey = `${symbol.toUpperCase()}:${interval}:${fromDate}:${toDate}`;
    const cached = getCachedChartData<CandleData[]>(cacheKey);
    if (cached) return cached;

    let result: CandleData[];

    if (interval === '5minute') {
        const min5mFromDate = new Date(toDate + 'T00:00:00Z');
        min5mFromDate.setUTCDate(min5mFromDate.getUTCDate() - 30);
        const min5mFromDateStr = min5mFromDate.toISOString().slice(0, 10);
        const safe5mFromDate = fromDate < min5mFromDateStr ? min5mFromDateStr : fromDate;

        const [historicalRes, intradayRes] = await Promise.all([
            getHistoricalCandles(instrumentKey, '5minute', safe5mFromDate, toDate).catch(() => ({ candles: [] })),
            getIntradayCandles(instrumentKey, '5minute').catch(() => ({ candles: [] })),
        ]);

        const IST_OFFSET_SECONDS = 19800;
        const candleMap = new Map<number, CandleData>();

        for (const c of [...historicalRes.candles, ...intradayRes.candles]) {
            const utcSeconds = Math.floor(new Date(c.timestamp).getTime() / 1000);
            const timeNum = utcSeconds + IST_OFFSET_SECONDS;
            candleMap.set(timeNum, {
                time: timeNum,
                open: c.open,
                high: c.high,
                low: c.low,
                close: c.close,
                volume: c.volume,
            });
        }

        result = Array.from(candleMap.values()).sort((a, b) => (a.time as number) - (b.time as number));
    } else {
        // For daily timeframe, fetch an extra 365 calendar days before fromDate so 200 DMA is available from day 1
        let fetchFromDate = fromDate;
        if (interval === 'day') {
            const extDateObj = new Date(fromDate + 'T00:00:00Z');
            extDateObj.setUTCDate(extDateObj.getUTCDate() - 365);
            fetchFromDate = extDateObj.toISOString().slice(0, 10);
        }

        // Upstox max date range for historical candle API is 10 years
        const minFromDateObj = new Date(toDate + 'T00:00:00Z');
        minFromDateObj.setUTCFullYear(minFromDateObj.getUTCFullYear() - 10);
        const minFromDateStr = minFromDateObj.toISOString().slice(0, 10);
        const safeFromDate = fetchFromDate < minFromDateStr ? minFromDateStr : fetchFromDate;

        const historicalRes = await getHistoricalCandles(instrumentKey, interval, safeFromDate, toDate).catch((err) => {
            chartLogger.warn(`Historical candles fetch failed for ${symbol} (${safeFromDate} to ${toDate}):`, err?.message || err);
            return { candles: [] };
        });

        const candleMap = new Map<string, CandleData>();
        for (const c of historicalRes.candles) {
            const dateStr = c.timestamp.slice(0, 10);
            candleMap.set(dateStr, {
                time: dateStr,
                open: c.open,
                high: c.high,
                low: c.low,
                close: c.close,
                volume: c.volume,
            });
        }

        result = Array.from(candleMap.values()).sort((a, b) => (a.time as string).localeCompare(b.time as string));
    }

    const ttl = getCandleCacheTTL(interval, toDate, todayStr, toDate === todayStr && await isMarketOpenAsync());
    setCachedChartData(cacheKey, result, ttl);
    return result;
}

/**
 * Fetch OHLCV candle data for a stock from Upstox API.
 * Supports '5minute' intraday and 'day', 'week', 'month'.
 */
export async function getStockCandles(
    symbol: string,
    interval: ChartInterval,
    fromDate: string,  // YYYY-MM-DD
    toDate: string     // YYYY-MM-DD
): Promise<CandleData[]> {
    const instrumentKey = await getInstrumentKey(symbol);
    if (!instrumentKey) {
        throw new Error(`Unknown symbol: ${symbol}`);
    }

    if (interval !== 'day') {
        return fetchCachedBaseCandles(symbol, instrumentKey, interval, fromDate, toDate);
    }

    const [baseCandles, ohlcMap] = await Promise.all([
        fetchCachedBaseCandles(symbol, instrumentKey, interval, fromDate, toDate),
        getOHLC([instrumentKey], '1d').catch(() => new Map()),
    ]);

    if (ohlcMap.size === 0) return baseCandles;

    const todayOhlc = ohlcMap.get(instrumentKey);
    if (!todayOhlc || todayOhlc.open <= 0) return baseCandles;

    const todayStr = todayISTYmd();
    const ohlcDate = todayOhlc.ts ? todayISTYmd(new Date(todayOhlc.ts)) : null;
    const isHoliday = ohlcDate ? false : await isTradingHoliday(new Date()).catch(() => false);
    const isTodaySession = checkIsTodaySession(ohlcDate, todayStr, isHoliday);

    const merged = [...baseCandles];
    const targetDate = isTodaySession ? todayStr : ohlcDate;
    if (!targetDate) return merged;

    const lastIdx = merged.length - 1;
    const bar: CandleData = {
        time: targetDate,
        open: todayOhlc.open,
        high: todayOhlc.high,
        low: todayOhlc.low,
        close: todayOhlc.close,
        volume: todayOhlc.volume,
    };

    if (isTodaySession) {
        if (lastIdx >= 0 && merged[lastIdx].time === targetDate) {
            merged[lastIdx] = bar;
        } else if (lastIdx < 0 || String(merged[lastIdx].time) < targetDate) {
            merged.push(bar);
        }
    } else if (!merged.some(c => c.time === targetDate)) {
        merged.push(bar);
        merged.sort((a, b) => (a.time as string).localeCompare(b.time as string));
    }

    return merged;
}

/**
 * Fetch all buy/sell trades for a stock to display as markers on the chart.
 * Deduplicates multiple buys or sells on the same date into a single marker.
 */
export async function getStockTrades(symbol: string): Promise<TradeMarker[]> {
    const transactions = await prisma.transaction.findMany({
        where: {
            symbol: symbol.toUpperCase(),
            type: { in: ['BUY', 'SELL'] },
        },
        orderBy: { date: 'asc' },
        select: {
            date: true,
            type: true,
            price: true,
            quantity: true,
        },
    });

    // Deduplicate trades by (date, type) so multiple buys/sells on the same day show as one marker
    const tradesByDateType = new Map<string, { time: string; type: 'BUY' | 'SELL'; price: number; quantity: number }>();

    for (const t of transactions) {
        const dateStr = t.date.toISOString().split('T')[0];
        const key = `${dateStr}_${t.type}`;
        const existing = tradesByDateType.get(key);
        if (!existing) {
            tradesByDateType.set(key, {
                time: dateStr,
                type: t.type as 'BUY' | 'SELL',
                price: t.price,
                quantity: t.quantity,
            });
        } else {
            // Aggregate quantity and weighted average price
            const totalQty = existing.quantity + t.quantity;
            const avgPrice = totalQty > 0
                ? (existing.price * existing.quantity + t.price * t.quantity) / totalQty
                : existing.price;
            existing.quantity = totalQty;
            existing.price = Number(avgPrice.toFixed(2));
        }
    }

    return Array.from(tradesByDateType.values()).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Fetch stock info for the header: current price, change, portfolio status.
 * Also returns today's OHLC from the market-quote/ohlc endpoint for accurate
 * live candle rendering on the daily chart.
 */
export async function getStockInfo(symbol: string): Promise<{
    symbol: string;
    instrumentKey?: string;
    currentPrice?: number;
    previousClose?: number;
    change?: number;
    changePercent?: number;
    inPortfolio: boolean;
    quantity?: number;
    invested?: number;
    pnl?: number;
    pnlPercent?: number;
    todayOHLC?: { open: number; high: number; low: number; close: number; volume: number };
} | null> {
    const upperSymbol = symbol.toUpperCase();
    const instrumentKey = await getInstrumentKey(upperSymbol);

    let currentPrice: number | undefined;
    let previousClose: number | undefined;
    let todayOHLC: { open: number; high: number; low: number; close: number; volume: number } | undefined;

    // Get live price, previous close, and today's OHLC from Upstox via single full quote call
    if (instrumentKey) {
        try {
            const fullQuotes = await getFullQuotes([instrumentKey]);
            const quote = fullQuotes.get(instrumentKey) || fullQuotes.get(instrumentKey.replace(/\|/g, ':'));
            if (quote) {
                currentPrice = quote.last_price;
                previousClose = quote.prev_close_price || quote.ohlc?.close;
                if (quote.ohlc && quote.ohlc.open > 0) {
                    const todayStr = todayISTYmd();
                    const ohlcDate = quote.ohlc.ts ? todayISTYmd(new Date(quote.ohlc.ts)) : null;
                    const now = new Date();
                    const isWeekend = [0, 6].includes(istDayOfWeek(now));
                    const { hour, minute } = istTimeParts(now);
                    const isPreMarket = hour * 60 + minute < 9 * 60 + 15;
                    const isHoliday = await isTradingHoliday(now).catch(() => false);
                    const isTodaySession = ohlcDate ? ohlcDate === todayStr : (!isWeekend && !isPreMarket && !isHoliday);
                    if (isTodaySession) {
                        todayOHLC = {
                            open: quote.ohlc.open,
                            high: quote.ohlc.high,
                            low: quote.ohlc.low,
                            close: quote.ohlc.close,
                            volume: quote.ohlc.volume ?? quote.volume ?? 0,
                        };
                    }
                }
            }
        } catch {
            // Fall back to latest ScreenerPrice if live quotes fail
        }
    }

    // Fallback: get latest close from ScreenerPrice
    if (currentPrice === undefined) {
        const latest = await prisma.screenerPrice.findFirst({
            where: { symbol: upperSymbol },
            orderBy: { date: 'desc' },
            select: { close: true },
        });
        if (latest) {
            currentPrice = latest.close;
        }
    }

    // Calculate change
    let change: number | undefined;
    let changePercent: number | undefined;
    if (currentPrice !== undefined && previousClose !== undefined && previousClose > 0) {
        change = currentPrice - previousClose;
        changePercent = (change / previousClose) * 100;
    }

    // Check portfolio status by computing net position from transactions
    const transactions = await prisma.transaction.findMany({
        where: { symbol: upperSymbol, type: { in: ['BUY', 'SELL'] } },
        select: { type: true, quantity: true, price: true },
    });

    let totalQty = 0;
    let totalInvested = 0;
    for (const t of transactions) {
        if (t.type === 'BUY') {
            totalQty += t.quantity;
            totalInvested += t.quantity * t.price;
        } else {
            // Reduce invested proportionally on sell
            if (totalQty > 0) {
                const avgCost = totalInvested / totalQty;
                totalQty -= t.quantity;
                totalInvested -= t.quantity * avgCost;
            }
        }
    }

    const inPortfolio = totalQty > 0.001;
    let pnl: number | undefined;
    let pnlPercent: number | undefined;

    if (inPortfolio && currentPrice !== undefined) {
        const currentValue = totalQty * currentPrice;
        pnl = currentValue - totalInvested;
        pnlPercent = totalInvested > 0 ? (pnl / totalInvested) * 100 : 0;
    }

    return {
        symbol: upperSymbol,
        instrumentKey,
        currentPrice,
        previousClose,
        change,
        changePercent,
        inPortfolio,
        quantity: inPortfolio ? totalQty : undefined,
        invested: inPortfolio ? totalInvested : undefined,
        pnl,
        pnlPercent,
        todayOHLC,
    };
}

export interface ChartBundleResult {
    candles: CandleData[];
    trades: TradeMarker[];
    stockInfo: Awaited<ReturnType<typeof getStockInfo>>;
}

/**
 * Consolidated initial chart fetch: single Server Action round-trip instead of 3.
 * Reuses a single getInstrumentKey, getFullQuotes, isTradingHoliday, and Prisma transactions query.
 */
export async function getChartBundle(
    symbol: string,
    interval: ChartInterval,
    fromDate: string,
    toDate: string
): Promise<ChartBundleResult> {
    const upperSymbol = symbol.toUpperCase();
    const instrumentKey = await getInstrumentKey(upperSymbol);

    if (!instrumentKey) {
        return {
            candles: [],
            trades: [],
            stockInfo: null,
        };
    }

    const [baseCandles, fullQuotes, transactions] = await Promise.all([
        fetchCachedBaseCandles(upperSymbol, instrumentKey, interval, fromDate, toDate).catch(() => [] as CandleData[]),
        getFullQuotes([instrumentKey]).catch(() => new Map()),
        prisma.transaction.findMany({
            where: {
                symbol: upperSymbol,
                type: { in: ['BUY', 'SELL'] },
            },
            orderBy: { date: 'asc' },
            select: {
                date: true,
                type: true,
                price: true,
                quantity: true,
            },
        }).catch(() => []),
    ]);

    // Build trade markers & net position from a single DB query
    const tradesByDateType = new Map<string, TradeMarker>();
    let totalQty = 0;
    let totalInvested = 0;

    for (const t of transactions) {
        if (t.type === 'BUY') {
            totalQty += t.quantity;
            totalInvested += t.quantity * t.price;
        } else if (totalQty > 0) {
            const avgCost = totalInvested / totalQty;
            totalQty -= t.quantity;
            totalInvested -= t.quantity * avgCost;
        }

        const dateStr = t.date.toISOString().split('T')[0];
        const key = `${dateStr}_${t.type}`;
        const existing = tradesByDateType.get(key);
        if (!existing) {
            tradesByDateType.set(key, {
                time: dateStr,
                type: t.type as 'BUY' | 'SELL',
                price: t.price,
                quantity: t.quantity,
            });
        } else {
            const aggQty = existing.quantity + t.quantity;
            const avgPrice = aggQty > 0
                ? (existing.price * existing.quantity + t.price * t.quantity) / aggQty
                : existing.price;
            existing.quantity = aggQty;
            existing.price = Number(avgPrice.toFixed(2));
        }
    }

    const trades = Array.from(tradesByDateType.values()).sort((a, b) =>
        String(a.time).localeCompare(String(b.time))
    );

    // Extract stockInfo & todayOHLC from the single fullQuote response
    let currentPrice: number | undefined;
    let previousClose: number | undefined;
    let todayOHLC: { open: number; high: number; low: number; close: number; volume: number } | undefined;
    const todayStr = todayISTYmd();

    const quote = fullQuotes.get(instrumentKey) || fullQuotes.get(instrumentKey.replace(/\|/g, ':'));
    if (quote) {
        currentPrice = quote.last_price;
        previousClose = quote.prev_close_price || quote.ohlc?.close;
        if (quote.ohlc && quote.ohlc.open > 0) {
            const ohlcDate = quote.ohlc.ts ? todayISTYmd(new Date(quote.ohlc.ts)) : null;
            const isHoliday = ohlcDate ? false : await isTradingHoliday(new Date()).catch(() => false);
            const isTodaySession = checkIsTodaySession(ohlcDate, todayStr, isHoliday);
            if (isTodaySession) {
                todayOHLC = {
                    open: quote.ohlc.open,
                    high: quote.ohlc.high,
                    low: quote.ohlc.low,
                    close: quote.ohlc.close,
                    volume: quote.ohlc.volume ?? quote.volume ?? 0,
                };
            }
        }
    }

    if (currentPrice === undefined) {
        const latest = await prisma.screenerPrice.findFirst({
            where: { symbol: upperSymbol },
            orderBy: { date: 'desc' },
            select: { close: true },
        }).catch(() => null);
        if (latest) {
            currentPrice = latest.close;
        }
    }

    // Merge today's OHLC directly into daily candles (no duplicate getOHLC call!)
    let candles = baseCandles;
    if (interval === 'day' && todayOHLC) {
        const merged = [...baseCandles];
        const bar: CandleData = {
            time: todayStr,
            open: todayOHLC.open,
            high: todayOHLC.high,
            low: todayOHLC.low,
            close: todayOHLC.close,
            volume: todayOHLC.volume,
        };
        const lastIdx = merged.length - 1;
        if (lastIdx >= 0 && merged[lastIdx].time === todayStr) {
            merged[lastIdx] = bar;
        } else if (lastIdx < 0 || String(merged[lastIdx].time) < todayStr) {
            merged.push(bar);
        }
        candles = merged;
    }

    let change: number | undefined;
    let changePercent: number | undefined;
    if (currentPrice !== undefined && previousClose !== undefined && previousClose > 0) {
        change = currentPrice - previousClose;
        changePercent = (change / previousClose) * 100;
    }

    const inPortfolio = totalQty > 0.001;
    let pnl: number | undefined;
    let pnlPercent: number | undefined;
    if (inPortfolio && currentPrice !== undefined) {
        const currentValue = totalQty * currentPrice;
        pnl = currentValue - totalInvested;
        pnlPercent = totalInvested > 0 ? (pnl / totalInvested) * 100 : 0;
    }

    return {
        candles,
        trades,
        stockInfo: {
            symbol: upperSymbol,
            instrumentKey,
            currentPrice,
            previousClose,
            change,
            changePercent,
            inPortfolio,
            quantity: inPortfolio ? totalQty : undefined,
            invested: inPortfolio ? totalInvested : undefined,
            pnl,
            pnlPercent,
            todayOHLC,
        },
    };
}
