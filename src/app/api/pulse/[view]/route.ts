import { readPulseDashboard, readPulseLive, readPulseMarket } from '@/lib/pulse/readers';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(_: Request, context: RouteContext<'/api/pulse/[view]'>) {
  if ((process.env.PULSE_ENABLED ?? 'true') !== 'true') return new Response(null, { status: 403, headers });
  const { view } = await context.params;
  try {
    const data =
      view === 'live'
        ? await readPulseLive()
        : view === 'market'
          ? await readPulseMarket()
          : view === 'dashboard'
            ? await readPulseDashboard()
            : null;
    return data ? Response.json(data, { headers }) : new Response(null, { status: 503, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
