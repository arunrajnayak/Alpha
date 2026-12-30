'use client';

import { idleSeconds, tabHeader } from './routes';

const lockKey = 'alpha-lock';
let proof = '';
let expires = 0;
let lastInput = 0;
let timer: number;
let closing = false;
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const active = () => !!proof;
export const snapshotGuard = () => {
  const current = proof;
  return () => !!current && proof === current && Date.now() < expires && !document.hidden;
};

export function lock(broadcast = true) {
  if (!proof || closing) return;
  closing = true;
  document.documentElement.style.display = 'none';
  document.title = 'Alpha';
  const headers = { 'Content-Type': 'application/json', [tabHeader]: proof };
  proof = '';
  window.clearInterval(timer);
  if (broadcast) {
    try {
      localStorage.setItem(lockKey, String(Date.now()));
    } catch {}
  }
  void fetch('/api/access', { method: 'POST', headers, body: JSON.stringify({ op: 'lock' }), keepalive: true }).catch(
    () => {}
  );
  // Drop the complete Next router cache, including prefetched owner segments.
  location.replace('/pulse');
}

export function enter(result: { proof: string; expires: number }) {
  if (!/^[a-f0-9]{64}$/.test(result.proof) || !(result.expires > Date.now()) || document.hidden || closing)
    throw Error('Please unlock again.');
  if (proof) return;
  proof = result.proof;
  expires = result.expires;
  lastInput = Date.now();
  let renewedAt = lastInput;
  let pending = false;
  // Next issues both Flight and Server Action requests via fetch. Never persist
  // the proof, add it to a URL, or forward it to a redirect or external host.
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (
      !proof ||
      url.origin !== location.origin ||
      url.pathname.startsWith('/_next/') ||
      url.pathname.startsWith('/api/pulse/')
    )
      return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!url.pathname.startsWith('/api/') && !headers.has('rsc') && !headers.has('next-action'))
      return original(input, init);
    if (Date.now() >= expires || document.hidden) {
      lock();
      throw Error('Locked');
    }
    headers.set(tabHeader, proof);
    const res = await original(input, { ...init, headers, redirect: 'error', cache: 'no-store' });
    if (res.headers.has('x-alpha-locked')) lock();
    return res;
  };
  const onInput = () => {
    if (Date.now() >= expires || Date.now() - lastInput >= idleSeconds * 1000) lock();
    else lastInput = Date.now();
  };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove'])
    window.addEventListener(type, onInput, { passive: true, capture: true });
  window.addEventListener('storage', (e) => {
    if (e.key === lockKey) lock(false);
  });
  window.addEventListener('offline', () => lock());
  window.addEventListener('pagehide', () => lock());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.replace('/pulse');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) lock();
  });
  timer = window.setInterval(async () => {
    const now = Date.now();
    if (now >= expires || now - lastInput >= idleSeconds * 1000) return lock();
    if (pending || now - renewedAt < 15000 || lastInput <= renewedAt) return;
    pending = true;
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"op":"renew"}',
      });
      if (!response.ok) return lock();
      const result = await response.json();
      if (!(result.expires > Date.now())) return lock();
      expires = result.expires;
      renewedAt = now;
    } catch {
      lock();
    } finally {
      pending = false;
    }
  }, 1000);
  listeners.forEach((notify) => notify());
}
