import { NextRequest, NextResponse } from 'next/server';
import { ownerSession } from '@/lib/access';
import { destination, paths, tabHeader } from '@/lib/pulse/routes';
import { verifyCronSecret } from '@/lib/cron-auth';

export async function proxy(req: NextRequest) {
  const { pathname: path, search } = req.nextUrl;
  const read = req.method === 'GET' || req.method === 'HEAD';
  const pass = () => {
    const response = NextResponse.next();
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  };
  if (
    read &&
    (path.startsWith('/_next/static/') ||
      [
        '/_vercel/insights/script.js',
        '/_vercel/speed-insights/script.js',
        '/icon.png',
        '/logo.webp',
        '/logo.png',
        '/_next/image',
      ].includes(path))
  )
    return NextResponse.next();
  // Public pages are read-only. Server Actions can be posted to any page.
  if (
    read &&
    (paths.includes(path) ||
      path === '/' ||
      path === '/live' ||
      /^\/api\/pulse\/(live|market|dashboard)$/.test(path) ||
      path === '/api/auth/kite/callback')
  )
    return pass();
  if (path === '/api/access' && req.method === 'POST') return pass();
  if (
    process.env.CRON_SECRET &&
    /^\/api\/(cron\/[\w-]+|admin\/[\w-]+|revalidate|sync-orders|recompute|portfolio\/snapshot)$/.test(path) &&
    !verifyCronSecret(req)
  )
    return pass();
  if (await ownerSession(req)) return pass();
  if (read && !path.startsWith('/api/') && !req.headers.has(tabHeader)) {
    const url = new URL('/pulse', req.url);
    const next = destination(path + search);
    if (next) url.searchParams.set('next', next);
    return NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } });
  }
  return new NextResponse(null, { status: 401, headers: { 'Cache-Control': 'no-store', 'x-alpha-locked': '1' } });
}
