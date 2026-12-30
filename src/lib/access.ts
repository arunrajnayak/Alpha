import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/db';

export const sessionName = 'alpha-session';
export const lifetime = 12 * 3600;
const nonce = () => randomBytes(32).toString('hex');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const config = (process.env.PORTFOLIO_PIN ?? '').trim();
export const configured = /^\d{4}$/.test(config);
// Changing the PIN invalidates existing sessions.
export const scope = 'access.' + digest(config).slice(0, 32) + '.';
const sessionKey = (token: string) => scope + 'session.' + digest(token);

export async function session(token?: string) {
  if (!configured || !token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await prisma.appConfig.findUnique({ where: { key: sessionKey(token) } });
  if (!row) return null;
  const expires = row.updatedAt.getTime() + lifetime * 1000;
  return expires > Date.now() ? { expires } : null;
}

export async function revoke(token?: string) {
  if (token) await prisma.appConfig.deleteMany({ where: { key: sessionKey(token) } });
}

export async function issue() {
  const token = nonce();
  await prisma.appConfig.deleteMany({
    where: {
      key: { startsWith: scope + 'session.' },
      updatedAt: { lt: new Date(Date.now() - lifetime * 1000) },
    },
  });
  await prisma.appConfig.create({ data: { key: sessionKey(token), value: 'pin' } });
  return token;
}

// Reserve an attempt atomically before checking the PIN. All serverless workers
// share this single-owner limit (max 5 attempts per 15-minute window).
export async function checkPin(pin: string) {
  const key = scope + 'attempts.' + Math.floor(Date.now() / 900000);
  const row = await prisma.appConfig.upsert({ where: { key }, create: { key, value: '0' }, update: {} });
  if (Number(row.value) >= 5) return 429;
  const claim = await prisma.appConfig.updateMany({
    where: { key, value: row.value },
    data: { value: String(Number(row.value) + 1) },
  });
  if (!claim.count) return 429;
  const expected = createHash('sha256').update(config).digest();
  const actual = createHash('sha256').update(pin).digest();
  if (!timingSafeEqual(actual, expected)) return 401;
  await prisma.appConfig.deleteMany({ where: { key: { startsWith: scope + 'attempts.' } } });
  return 200;
}
