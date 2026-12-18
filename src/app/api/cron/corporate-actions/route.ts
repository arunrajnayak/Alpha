/**
 * Corporate Actions Sync Cron Job
 *
 * Runs weekdays at 5:00 AM IST (23:30 UTC) to:
 * 1. Sync splits and bonuses for portfolio holdings via Upstox Fundamentals API (NSE fallback).
 * 2. Pre-sync a rotating 1/9th shard (~400 stocks/day) of the entire NSE screener universe
 *    into ScreenerCorporateAction so upcoming ex-dates are discovered ahead of time within
 *    Upstox's 2,000 req / 30 min quota.
 */

import { NextRequest, NextResponse } from 'next/server';
import { processCorporateActions, syncScreenerUniverseShard } from '@/lib/corporate-actions';
import { verifyCronSecret } from '@/lib/cron-auth';
import { apiLogger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
    const authError = verifyCronSecret(request);
    if (authError) return authError;

    const startTime = Date.now();
    const searchParams = request.nextUrl.searchParams;
    const scope = searchParams.get('scope') || 'all'; // 'all' | 'portfolio' | 'universe'
    const shardParam = searchParams.get('shard');
    const isAllShards = shardParam === 'all';
    const parsedShard = shardParam !== null && !isAllShards ? parseInt(shardParam, 10) : undefined;
    if (shardParam !== null && !isAllShards && (Number.isNaN(parsedShard!) || parsedShard! < 0)) {
        return NextResponse.json({ error: 'Invalid shard parameter' }, { status: 400 });
    }

    apiLogger.info(`Starting daily corporate actions sync (scope=${scope})...`);

    try {
        const portfolioResult =
            scope === 'universe' ? null : await processCorporateActions();

        const universeResult =
            scope === 'portfolio'
                ? null
                : await syncScreenerUniverseShard(isAllShards ? 0 : parsedShard, isAllShards ? 1 : 9);

        const success =
            (portfolioResult ? portfolioResult.success : true) &&
            (universeResult ? universeResult.success : true);

        apiLogger.info(
            `Completed: portfolio=${portfolioResult?.actionsAdded ?? 0} added, ` +
            `universe=${universeResult ? `${universeResult.discovered}/${universeResult.checked} (shard ${universeResult.shardIndex + 1}/${universeResult.totalShards})` : 'skipped'}`
        );

        return NextResponse.json({
            success,
            message: portfolioResult?.message ?? 'Universe shard sync complete',
            actionsAdded: portfolioResult?.actionsAdded ?? 0,
            portfolio: portfolioResult,
            universeShard: universeResult,
            durationMs: Date.now() - startTime,
        }, { status: success ? 200 : 500 });

    } catch (error) {
        apiLogger.error('Error:', error);
        return NextResponse.json({
            success: false,
            error: 'Corporate actions sync failed',
            details: (error as Error).message,
            durationMs: Date.now() - startTime,
        }, { status: 500 });
    }
}
