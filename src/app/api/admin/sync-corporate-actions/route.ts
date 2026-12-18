/**
 * Admin endpoint to sync corporate actions from Upstox (with NSE fallback) for a custom date range,
 * or trigger a universe shard sync.
 *
 * Usage:
 *   GET /api/admin/sync-corporate-actions?from=2026-01-01&to=2026-12-31
 *   GET /api/admin/sync-corporate-actions?scope=universe&shard=0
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

    const searchParams = request.nextUrl.searchParams;
    const scope = searchParams.get('scope') || 'portfolio';
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    const shardParam = searchParams.get('shard');

    const fromDate = fromParam ? new Date(fromParam) : undefined;
    const toDate = toParam ? new Date(toParam) : undefined;
    const isAllShards = shardParam === 'all';
    const parsedShard = shardParam !== null && !isAllShards ? parseInt(shardParam, 10) : undefined;

    if (fromParam && isNaN(fromDate!.getTime())) {
        return NextResponse.json({ error: 'Invalid from date' }, { status: 400 });
    }
    if (toParam && isNaN(toDate!.getTime())) {
        return NextResponse.json({ error: 'Invalid to date' }, { status: 400 });
    }
    if (shardParam !== null && !isAllShards && (Number.isNaN(parsedShard!) || parsedShard! < 0)) {
        return NextResponse.json({ error: 'Invalid shard parameter' }, { status: 400 });
    }

    const startTime = Date.now();
    apiLogger.info(`Admin corporate actions sync (scope=${scope}, from=${fromParam || 'default'}, to=${toParam || 'default'})...`);

    try {
        const portfolioResult =
            scope === 'universe' ? null : await processCorporateActions(fromDate, toDate);

        const universeResult =
            scope === 'portfolio'
                ? null
                : await syncScreenerUniverseShard(isAllShards ? 0 : parsedShard, isAllShards ? 1 : 9);

        const success =
            (portfolioResult ? portfolioResult.success : true) &&
            (universeResult ? universeResult.success : true);

        return NextResponse.json({
            success,
            ...(portfolioResult ?? {}),
            universeShard: universeResult,
            durationMs: Date.now() - startTime,
        }, { status: success ? 200 : 500 });

    } catch (error) {
        apiLogger.error('Corporate actions sync failed:', error);
        return NextResponse.json({
            success: false,
            error: 'Sync failed',
            details: (error as Error).message,
            durationMs: Date.now() - startTime,
        }, { status: 500 });
    }
}
