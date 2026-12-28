import { NextRequest, NextResponse } from 'next/server';
import { session, sessionName } from '@/lib/access';
import { verifyCronSecret } from '@/lib/cron-auth';

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const read = req.method === 'GET' || req.method === 'HEAD';
  if (read && (path.startsWith('/_next/static/') || path === '/icon.png' || path === '/favicon.ico' ||
      path === '/logo.webp' || path === '/logo.png' || path.startsWith('/_next/webpack-hmr'))) {
    return NextResponse.next();
  }
  const next = NextResponse.next();
  next.headers.set('Cache-Control', 'private, no-store');
  // Never allow a Server Action POST through a public page.
  if (read && path === '/unlock') return next;
  if (path === '/api/access' && req.method === 'POST' && !req.headers.has('next-action')) return next;
  if (path === "/api/recompute" && await session(req.cookies.get(sessionName)?.value)) return next;
  if (/^\/api\/(cron\/[^/]+|admin\/[^/]+|portfolio\/snapshot|sync-orders|revalidate|recompute)$/.test(path)) {
    return verifyCronSecret(req) ?? next;
  }
  if (await session(req.cookies.get(sessionName)?.value)) return next;
  if (!read || path.startsWith('/api/')) {
    return NextResponse.json({ error: 'Locked' }, { status: 401 });
  }
  // Rewrite only page reads. Never run an owner page or action for a guest.
  const stock = /^\/stock\/([^/]+)$/.exec(path);
  if (stock || /^\/(live|market|dashboard|screener|portfolio|snapshots|daily|weekly|trades|exits|settings)?$/.test(path)) {
    const target = req.nextUrl.clone();
    target.pathname = '/privacy/' + (stock ? 'stock' : path.slice(1) || 'live');
    if (stock) target.searchParams.set('symbol', decodeURIComponent(stock[1]));
    return NextResponse.rewrite(target, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  return NextResponse.redirect(new URL('/unlock', req.url));
}
