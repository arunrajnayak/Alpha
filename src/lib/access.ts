import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { prisma } from '@/lib/db';

import type { NextRequest } from 'next/server';
import { idleSeconds, tabHeader } from './pulse/routes';

export const sessionName = 'alpha-session';
export const lifetime = idleSeconds;
export const nonce = () => randomBytes(32).toString('hex');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const config = process.env.PORTFOLIO_PIN_HASH ?? '';
export const configured = /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(config);
// Changing the PIN hash invalidates sessions and enrolled credentials.
export const scope = 'access.' + digest(config).slice(0, 32) + '.';
const sessionKey = (token: string) => scope + 'session.' + digest(token);

// Bind a shared HttpOnly cookie to an independent, memory-only tab proof.
export function requestToken(req: NextRequest) {
  const cookie = req.cookies.get(sessionName)?.value;
  const proof = req.headers.get(tabHeader);
  if (!cookie || !proof || !/^[a-f0-9]{64}$/.test(cookie) || !/^[a-f0-9]{64}$/.test(proof)) return;
  return digest(cookie + proof);
}

export function ownerSession(req: NextRequest) {
  return session(requestToken(req));
}

export async function renew(token?: string) {
  if (!token || !configured) return false;
  const now = new Date();
  const result = await prisma.appConfig.updateMany({
    where: { key: sessionKey(token), updatedAt: { gt: new Date(now.getTime() - lifetime * 1000) } },
    data: { updatedAt: now },
  });
  return result.count === 1;
}

export async function session(token?: string) {
  if (!configured || !token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await prisma.appConfig.findUnique({ where: { key: sessionKey(token) } });
  if (!row) return null;
  const expires = row.updatedAt.getTime() + lifetime * 1000;
  return expires > Date.now() ? { expires, pin: row.value === 'pin' } : null;
}

export async function revoke(token?: string) {
  if (token) await prisma.appConfig.deleteMany({ where: { key: sessionKey(token) } });
}

export async function issue(method: 'pin' | 'passkey') {
  const cookie = nonce(),
    proof = nonce();
  const token = digest(cookie + proof);
  await prisma.appConfig.deleteMany({
    where: {
      key: { startsWith: scope + 'session.' },
      updatedAt: { lt: new Date(Date.now() - lifetime * 1000) },
    },
  });
  await prisma.appConfig.create({ data: { key: sessionKey(token), value: method } });
  return { cookie, proof };
}

// Reserve an attempt atomically before doing expensive work. All Vercel workers
// share this single-owner limit. Concurrent requests cannot reuse a slot.
export async function checkPin(pin: string) {
  const key = scope + 'attempts.' + Math.floor(Date.now() / 900000);
  const row = await prisma.appConfig.upsert({ where: { key }, create: { key, value: '0' }, update: {} });
  if (Number(row.value) >= 5) return 429;
  const claim = await prisma.appConfig.updateMany({
    where: { key, value: row.value },
    data: { value: String(Number(row.value) + 1) },
  });
  if (!claim.count) return 429;
  const [salt, hash] = config.split('.');
  const result = (await promisify(scrypt)(pin, salt, 32)) as Buffer;
  if (!timingSafeEqual(result, Buffer.from(hash, 'hex'))) return 401;
  await prisma.appConfig.deleteMany({ where: { key: { startsWith: scope + 'attempts.' } } });
  return 200;
}
