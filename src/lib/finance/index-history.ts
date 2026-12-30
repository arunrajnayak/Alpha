import { prisma } from '@/lib/db';
import { addDays, format, subDays } from 'date-fns';
import { getHistoricalCandles, hasValidToken } from '../upstox-client';
import { getFullQuotes } from '@/lib/upstox/client';
import { getInstrumentKey } from '../instrument-service';
import { fetchNSEIndexHistory } from '../nse-api';
import { parseNSEDateToUTC } from '@/lib/format';
import { financeLogger } from '@/lib/logger';
import { todayUTCMidnightForISTDay } from '@/lib/tz';

// Fetch Nifty History
export async function updateIndexHistory(startDate: Date) {
    const indices = [
        { symbol: 'NIFTY50', displayName: 'NIFTY 50' },
        { symbol: 'NIFTY500_MOMENTUM50', displayName: 'NIFTY500 MOMENTUM 50' },
        { symbol: 'NIFTY_MIDCAP100', displayName: 'NIFTY MIDCAP 100' },
        { symbol: 'NIFTY_SMALLCAP250', displayName: 'NIFTY SMALLCAP 250' },
        { symbol: 'NIFTY_MICROCAP250', displayName: 'NIFTY MICROCAP 250' }
    ];
    const today = new Date();

    for (const { symbol, displayName } of indices) {
        try {
            const latest = await prisma.indexHistory.findFirst({
                where: { symbol },
                orderBy: { date: 'desc' }
            });
            // Refetch last 5 days to ensure any gap-filled days are corrected with real data if available
            const fetchStart = latest ? subDays(latest.date, 5) : startDate;

            if (fetchStart > today) continue;

            financeLogger.info(`[Index] Updating ${symbol} (${displayName}) from ${fetchStart.toISOString().split('T')[0]}`);

            let dataPoints: { date: Date, close: number }[] = [];

            try {
                const indexKey = await getInstrumentKey(displayName);
                if (indexKey) {
                    const fromDate = format(fetchStart, 'yyyy-MM-dd');
                    const toDate = format(today, 'yyyy-MM-dd');

                    const result = await getHistoricalCandles(indexKey, 'day', fromDate, toDate);
                    if (result.candles && result.candles.length > 0) {
                        // Extract date portion from timestamp to avoid IST->UTC timezone shift
                        dataPoints = result.candles.map(c => {
                            const dateStr = c.timestamp.split('T')[0];
                            return {
                                date: new Date(dateStr + 'T00:00:00.000Z'),
                                close: c.close
                            };
                        });
                        financeLogger.debug(`[Index] Got ${dataPoints.length} records from Upstox for ${symbol}`);
                    }
                }
            } catch (error) {
                financeLogger.warn(`[Index] Upstox fetch failed for ${symbol}:`, error);
            }

            // FALLBACK: Try NSE if Upstox returned no data (e.g. Special Trading Session not yet in API or Upstox failure)
            if (dataPoints.length === 0) {
                try {
                    financeLogger.debug(`[Index] Falling back to NSE for ${symbol}...`);
                    const nseData = await fetchNSEIndexHistory(displayName, fetchStart, today);

                    if (nseData && nseData.data) {
                        let records: { EOD_TIMESTAMP: string; EOD_CLOSE_INDEX_VAL: number }[] = [];

                        if ('indexCloseOnlineRecords' in nseData.data) {
                             records = nseData.data.indexCloseOnlineRecords;
                        } else if (Array.isArray(nseData.data)) {
                             records = nseData.data;
                        }

                        if (records.length > 0) {
                            dataPoints = records
                                .map((r) => ({
                                    date: parseNSEDateToUTC(r.EOD_TIMESTAMP),
                                    close: r.EOD_CLOSE_INDEX_VAL
                                }))
                                .filter((d): d is { date: Date; close: number } => d.date !== null && !isNaN(d.date.getTime()));

                            financeLogger.debug(`[Index] Got ${dataPoints.length} records from NSE for ${symbol}`);
                        }
                    }
                } catch (nseError) {
                    financeLogger.warn(`[Index] NSE fallback failed for ${symbol}:`, nseError);
                }
            }

            // FALLBACK 2: Check Upstox full quote for recent session / today if missing from candle history
            try {
                const indexKey = await getInstrumentKey(displayName);
                if (indexKey && (await hasValidToken())) {
                    const quotes = await getFullQuotes([indexKey]);
                    const q = quotes.get(indexKey);
                    if (q?.ohlc?.close && q.ohlc.ts) {
                        const quoteDate = new Date(q.ohlc.ts);
                        const dateStr = format(quoteDate, 'yyyy-MM-dd');
                        const hasThisDate = dataPoints.some(dp => format(dp.date, 'yyyy-MM-dd') === dateStr);
                        if (!hasThisDate) {
                            dataPoints.push({
                                date: new Date(dateStr + 'T00:00:00.000Z'),
                                close: q.ohlc.close
                            });
                            financeLogger.debug(`[Index] Injected quote close ${q.ohlc.close} for ${symbol} on ${dateStr}`);
                        }
                    }
                }
            } catch (quoteErr) {
                financeLogger.debug(`[Index] Live quote injection fallback failed for ${symbol}:`, quoteErr);
            }

            // 2. Gap Filling (Weekend Propagation)
            // Ensure continuous series by filling weekends with last known price
            const fullSeries: { date: Date, close: number, symbol: string }[] = [];

            // Get last known close from DB (if available) BEFORE the content we are about to rewrite
            const previousRecord = await prisma.indexHistory.findFirst({
                where: { symbol, date: { lt: fetchStart } },
                orderBy: { date: 'desc' }
            });
            let lastClose = previousRecord ? previousRecord.close : (latest ? latest.close : 0);

            // Create a Map for easy lookup of fetched data
            const fetchedMap = new Map<string, number>();
            dataPoints.forEach(d => fetchedMap.set(format(d.date, 'yyyy-MM-dd'), d.close));

            // Iterate from fetchStart to today
            let cursor = todayUTCMidnightForISTDay(fetchStart);
            const endDay = todayUTCMidnightForISTDay(today);
            // Safety: Limit loop to avoid infinite loops if dates are weird
            const SAFETY_LIMIT = 365 * 2;
            let loopCount = 0;

            while (cursor <= endDay && loopCount < SAFETY_LIMIT) {
                const dKey = format(cursor, 'yyyy-MM-dd');

                const dow = cursor.getUTCDay();
                const isWeekday = dow !== 0 && dow !== 6;
                const isToday = cursor.getTime() === endDay.getTime();

                if (fetchedMap.has(dKey)) {
                     // We have fresh data
                     lastClose = fetchedMap.get(dKey)!;
                     fullSeries.push({ date: new Date(cursor), close: lastClose, symbol });
                } else if (isToday && isWeekday) {
                     // Skip forward-filling today on a weekday so mid-day runs do not
                     // poison IndexHistory with yesterday's close before EOD candles land.
                     financeLogger.debug(`[Index] Skipping forward-fill for ${symbol} on current weekday ${dKey}`);
                } else if (lastClose > 0) {
                     // Missing data (Weekend OR past Weekday Holiday) -> Propagate last close
                     fullSeries.push({ date: new Date(cursor), close: lastClose, symbol });
                }

                cursor = addDays(cursor, 1);
                loopCount++;
            }

            if (fullSeries.length > 0) {
                // Delete existing records in the overlap range
                await prisma.indexHistory.deleteMany({
                    where: {
                        symbol: symbol,
                        date: {
                            gte: fullSeries[0].date,
                            lte: fullSeries[fullSeries.length - 1].date
                        }
                    }
                });

                // Insert new series
                await prisma.indexHistory.createMany({
                    data: fullSeries.map(d => ({
                        date: d.date,
                        close: d.close,
                        symbol: d.symbol
                    }))
                });
                financeLogger.info(`[Index] Upserted ${fullSeries.length} records for ${symbol}`);
            } else {
                financeLogger.warn(`[Index] Failed to fetch any data for ${symbol}`);
            }

        } catch(e) {
            financeLogger.error(`Failed to handle index ${symbol}:`, e);
        }
    }
}
