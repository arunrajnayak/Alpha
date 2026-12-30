'use client';

// The key is returned only after owner verification. Keep drafts device-local.
const storage = 'rebalance-draft-v3';
const legacy = ['rebalance-draft-v2', 'rebalance-draft-v1'];
let key: CryptoKey | undefined;
let current: string | null = null;
let version = 0;

export async function openDraft(secret: string) {
  const material = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
  const next = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const saved = localStorage.getItem(storage);
  if (saved) {
    const { iv, data } = JSON.parse(saved);
    current = new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, next, new Uint8Array(data))
    );
  }
  key = next;
  const old = localStorage.getItem(legacy[0]) ?? localStorage.getItem(legacy[1]);
  if (!saved && old) await saveDraft(old);
  for (const name of legacy) localStorage.removeItem(name);
}

export function readDraft() {
  if (!key) throw Error('Unable to restore draft.');
  return current;
}

export async function saveDraft(raw: string) {
  if (!key) throw Error('Draft unavailable');
  const id = ++version;
  current = raw;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(raw));
  if (id === version)
    localStorage.setItem(storage, JSON.stringify({ iv: Array.from(iv), data: Array.from(new Uint8Array(encrypted)) }));
}

export function clearDraft() {
  version++;
  current = null;
  localStorage.removeItem(storage);
  for (const name of legacy) localStorage.removeItem(name);
}
