'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { access, clearPrivateData, passkey } from '@/lib/biometrics';

export default function Unlock({ indices, close }: { close?: () => void; indices: {name: string, percentChange: number}[] }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(clearPrivateData, []);

  async function unlock(useKey: boolean) {
    setBusy(true);
    setError('');
    try {
      if (useKey) await passkey(false);
      else await access('pin', { pin });
      if (close) location.reload();
      else location.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
      setPin('');
      setBusy(false);
    }
  }

  return (
    <div className={close ? 'text-white' : 'min-h-dvh grid place-items-center p-5 bg-slate-950 text-white'}>
      <form className="w-full max-w-sm rounded-3xl border border-white/10 bg-slate-900 p-7 shadow-xl"
        onSubmit={event => { event.preventDefault(); void unlock(false); }}>
        <div className="flex justify-between items-center text-sm mb-8">
          <strong className="text-indigo-300 text-xl">Alpha</strong>
          <span className="text-slate-400">Privacy mode</span>
        </div>
        <div className="flex gap-8 mb-7 text-sm text-slate-400">
          {['Portfolio value', 'Today’s P&L'].map(label =>
            <div key={label}>{label}<div className="mt-1 text-lg text-slate-200 tracking-widest">₹ ••••••</div></div>)}
        </div>
        <label htmlFor="pin" className="text-sm">Six-digit passcode</label>
        <input id="pin" type="password" autoComplete="current-password" inputMode="numeric" required
          className="mt-2 w-full text-center tracking-[.6em] text-2xl rounded-xl bg-slate-950 border border-slate-700 p-3 focus:outline-indigo-400"
          maxLength={6} pattern="[0-9]{6}" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g,''))} />
        {error && <p role="alert" className="text-rose-300 text-sm mt-3">{error}</p>}
        <button disabled={busy || pin.length !== 6} className="w-full rounded-xl bg-indigo-600 p-3 mt-4 disabled:opacity-60">
          {busy ? 'Verifying…' : 'Unlock portfolio'}
        </button>
        <button disabled={busy} type="button" className="w-full rounded-xl border border-slate-700 p-3 mt-3"
          onClick={() => unlock(true)}>Use Touch ID or passkey</button>
        <p className="text-xs mt-3 text-slate-400">Set up a passkey in Settings after your first unlock.</p>
        {close ? <button type="button" className="mt-4 w-full text-sm" onClick={close}>Cancel</button>
          : <Link prefetch={false} className="mt-4 block text-center text-sm" href="/">Continue in privacy mode</Link>}
        {indices.length > 0 && <div className="border-t border-white/10 pt-4 mt-6 flex justify-between text-xs">
          {indices.map(i => <span key={i.name}>{i.name} <span className={i.percentChange >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
            {i.percentChange.toFixed(2)}%</span></span>)}
        </div>}
      </form>
    </div>
  );
}
