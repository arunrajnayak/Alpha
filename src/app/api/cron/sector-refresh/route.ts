import { NextResponse } from 'next/server';
import { refreshSectorMappings } from '@/app/actions/sectors';
import { verifyCronSecret } from '@/lib/cron-auth';
import { apiLogger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 5 minutes for chunked Upstox profile sync

/**
 * Cron endpoint to refresh sector mappings from Upstox Fundamentals Profile API.
 * Uses stale-first chunking (450 stocks/run) to stay within Upstox's 2,000 req/30 min limit
 * and Vercel's 300s timeout. Schedule multiple 30-min-spaced windows monthly to cover all NSE stocks.
 *
 * GET /api/cron/sector-refresh?maxRequests=450&scope=all
 */
export async function GET(request: Request) {
  const authError = verifyCronSecret(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const maxParam = Number(url.searchParams.get('maxRequests'));
  const maxRequests = Number.isFinite(maxParam) && maxParam > 0 ? Math.min(maxParam, 600) : 450;
  const scope = url.searchParams.get('scope') === 'portfolio' ? 'portfolio' : 'all';

  apiLogger.info(`Starting Upstox sector refresh (scope=${scope}, maxRequests=${maxRequests})...`);

  try {
    const result = await refreshSectorMappings({ maxRequests, scope });

    if (result.success) {
      apiLogger.info(
        `Sector refresh chunk done: updated=${result.updated}, remaining=${result.remaining}, ` +
        `pruned=${result.pruned}, rateLimited=${result.rateLimited}`
      );
      return NextResponse.json({
        success: true,
        count: result.count,
        updated: result.updated,
        skipped: result.skipped,
        remaining: result.remaining,
        pruned: result.pruned,
        legacyProtected: result.legacyProtected,
        rateLimited: result.rateLimited,
        errorsCount: result.errors.length,
        message: result.rateLimited
          ? `Paused on rate limit after updating ${result.updated} mappings (${result.remaining} remaining)`
          : `Updated ${result.updated} sector mappings (${result.remaining} remaining, ${result.pruned} pruned)`,
      });
    } else {
      apiLogger.error('Sector refresh failed:', result.error);
      return NextResponse.json({
        success: false,
        error: result.error,
      }, { status: 500 });
    }
  } catch (error) {
    apiLogger.error('Error in sector refresh cron:', error);
    return NextResponse.json({
      success: false,
      error: (error as Error).message,
    }, { status: 500 });
  }
}
