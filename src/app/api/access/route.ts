import { NextRequest, NextResponse } from 'next/server';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { prisma } from '@/lib/db';
import {
  checkPin,
  configured,
  issue,
  lifetime,
  nonce,
  renew,
  requestToken,
  revoke,
  scope,
  session,
  sessionName,
} from '@/lib/access';

const reply = (status: number, body: object = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const cookie = {
  httpOnly: true,
  sameSite: 'strict' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
};
const challengeName = 'alpha-challenge';
const credential = scope + 'credential';

async function unlock(method: 'pin' | 'passkey') {
  const { cookie: value, proof } = await issue(method);
  const key = 'access.device-drafts';
  const draft = await prisma.appConfig.upsert({
    where: { key },
    create: { key, value: Buffer.from(nonce(), 'hex').toString('base64') },
    update: {},
  });
  const res = reply(200, { proof, draftKey: draft.value, expires: Date.now() + lifetime * 1000 });
  res.cookies.set(sessionName, value, { ...cookie, maxAge: lifetime });
  return res;
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin || origin !== req.nextUrl.origin || req.headers.get('content-type') !== 'application/json')
    return reply(403);
  const token = requestToken(req);
  const body = await req.json().catch(() => null);
  const op = body?.op;
  if (op === 'lock') {
    await revoke(token);
    const res = reply(200);
    res.cookies.set(sessionName, '', { ...cookie, maxAge: 0 });
    return res;
  }
  if (!configured) return reply(503);
  if (op === 'renew') {
    if (!(await renew(token))) return reply(401);
    const res = reply(200, { expires: Date.now() + lifetime * 1000 });
    res.cookies.set(sessionName, req.cookies.get(sessionName)!.value, { ...cookie, maxAge: lifetime });
    return res;
  }
  if (op === 'status') {
    const owner = await session(token);
    return reply(200, { expires: owner?.expires ?? 0 });
  }
  if (op === 'remove') {
    if (!(await session(token))?.pin) return reply(403);
    await prisma.appConfig.deleteMany({ where: { key: credential } });
    return reply(200);
  }
  if (op === 'pin') {
    if (typeof body.pin !== 'string' || !/^\d{6}$/.test(body.pin)) return reply(400);
    const result = await checkPin(body.pin);
    return result === 200 ? unlock('pin') : reply(result);
  }
  const rpID = req.nextUrl.hostname;
  const register = op === 'register' || op === 'enroll';
  if (register && !(await session(token))?.pin) return reply(403);
  if (op === 'register' || op === 'login') {
    const options = register
      ? await generateRegistrationOptions({
          rpName: 'Alpha Portfolio',
          rpID,
          userName: 'Owner',
          authenticatorSelection: {
            userVerification: 'required',
            residentKey: 'required',
            authenticatorAttachment: 'platform',
          },
        })
      : await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    const id = nonce();
    await prisma.appConfig.deleteMany({
      where: {
        key: { startsWith: scope + 'challenge.' },
        updatedAt: { lt: new Date(Date.now() - 120000) },
      },
    });
    await prisma.appConfig.create({ data: { key: scope + 'challenge.' + id, value: op + '.' + options.challenge } });
    const res = reply(200, options);
    res.cookies.set(challengeName, id, { ...cookie, maxAge: 120 });
    return res;
  }
  const id = req.cookies.get(challengeName)?.value;
  if (!id || !['enroll', 'verify', 'test'].includes(op)) return reply(400);
  const row = await prisma.appConfig.delete({ where: { key: scope + 'challenge.' + id } }).catch(() => null);
  if (!row || Date.now() - row.updatedAt.getTime() > 120000) return reply(401);
  const [kind, expectedChallenge] = row.value.split('.');
  if (kind !== (register ? 'register' : 'login')) return reply(401);
  const params = {
    response: body.response,
    expectedOrigin: origin,
    expectedRPID: rpID,
    expectedChallenge,
    requireUserVerification: true,
  };
  try {
    if (register) {
      const result = await verifyRegistrationResponse(params);
      if (!result.verified || !result.registrationInfo) return reply(401);
      const key = result.registrationInfo.credential;
      const value = JSON.stringify({ ...key, publicKey: Buffer.from(key.publicKey).toString('base64url'), rpID });
      await prisma.appConfig.upsert({
        where: { key: credential },
        create: { key: credential, value },
        update: { value },
      });
      return reply(200);
    }
    const stored = await prisma.appConfig.findUnique({ where: { key: credential } });
    if (!stored) return reply(401);
    const key = JSON.parse(stored.value);
    if (key.rpID !== rpID || key.id !== body.response.id) return reply(401);
    const result = await verifyAuthenticationResponse({
      ...params,
      credential: { ...key, publicKey: Buffer.from(key.publicKey, 'base64url') },
    });
    if (!result.verified) return reply(401);
    key.counter = result.authenticationInfo.newCounter;
    const changed = await prisma.appConfig.updateMany({
      where: { key: credential, value: stored.value },
      data: { value: JSON.stringify(key) },
    });
    if (!changed.count) return reply(401);
  } catch {
    return reply(401);
  }
  return op === 'test' ? reply(200) : unlock('passkey');
}
