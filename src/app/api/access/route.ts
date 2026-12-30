import { NextRequest, NextResponse } from 'next/server';
import { checkPin, configured, issue, lifetime, revoke, session, sessionName } from '@/lib/access';

const reply = (status: number, body: object = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
};

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin || origin !== req.nextUrl.origin || req.headers.get('content-type') !== 'application/json') {
    return reply(403);
  }

  const token = req.cookies.get(sessionName)?.value;
  const body = await req.json().catch(() => null);
  const op = body?.op;

  if (op === 'lock') {
    await revoke(token);
    const res = reply(200);
    res.cookies.set(sessionName, '', { ...cookieOptions, maxAge: 0 });
    return res;
  }

  if (!configured) return reply(503);

  if (op === 'status') {
    const owner = await session(token);
    return reply(200, { expires: owner?.expires ?? 0 });
  }

  if (op === 'pin') {
    if (typeof body.pin !== 'string' || !/^\d{4}$/.test(body.pin)) return reply(400);
    const result = await checkPin(body.pin);
    if (result !== 200) return reply(result);
    const res = reply(200, { expires: Date.now() + lifetime * 1000 });
    res.cookies.set(sessionName, await issue(), { ...cookieOptions, maxAge: lifetime });
    return res;
  }

  return reply(400);
}
