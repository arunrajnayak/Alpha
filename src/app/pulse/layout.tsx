'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import { Fingerprint, LockKeyhole } from 'lucide-react';
import { ActionButton, Field } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { Notice } from '@/components/ui/Notice';
import { access, passkey, isBiometricSupported, isBiometricRequirementEnabled } from '@/lib/biometrics';
import { destination, paths } from '@/lib/pulse/routes';
import { openDraft } from '@/lib/pulse/draft';
import { enter } from '@/lib/pulse/tab';

export default function PulseLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const next = destination(useSearchParams().get('next'));
  const [show, setShow] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(false);
  const attempt = useRef(0);
  useEffect(() => {
    isBiometricSupported().then((ok) => setSupported(ok && isBiometricRequirementEnabled()));
    return () => {
      attempt.current = -1;
    };
  }, []);
  function close() {
    attempt.current++;
    setShow(false);
    setError('');
    setPin('');
    setBusy(false);
    if (next) router.replace(path);
  }
  async function unlock(bio: boolean) {
    if (busy || (!bio && pin.length !== 6)) return;
    const version = ++attempt.current;
    setBusy(true);
    setPin('');
    setError('');
    try {
      const result = bio ? await passkey(false) : await access('pin', { pin });
      if (attempt.current !== version) return;
      // Storage restrictions or a damaged draft must not block owner access.
      await openDraft(result.draftKey).catch(() => {});
      if (attempt.current !== version) return;
      enter(result);
      router.replace(next ?? '/live/full');
    } catch (e) {
      if (attempt.current === version) {
        setBusy(false);
        setError(e instanceof Error ? e.message : 'Verification failed.');
      }
    }
  }
  return (
    <div className="h-dvh flex flex-col">
      <header className="border-b border-border bg-card pt-[var(--sat)]">
        <div className="page-frame flex flex-wrap items-center justify-between gap-2 py-3">
          <Link href="/pulse" className="font-semibold tracking-tight">
            Alpha <span className="text-brand-highlight-text">Pulse</span>
          </Link>
          <nav className="order-last w-full sm:order-none sm:w-auto flex items-center gap-1">
            {paths.map((href, i) => (
              <Link
                key={href}
                href={href}
                aria-current={path === href ? 'page' : undefined}
                className={
                  'rounded-lg flex-1 text-center text-sm px-3 py-2 transition-colors ' +
                  (path === href
                    ? 'bg-brand-highlight/15 text-brand-highlight-text'
                    : 'text-muted-foreground hover:bg-muted')
                }
              >
                {['Live', 'Markets', 'Dashboard'][i]}
              </Link>
            ))}
          </nav>
          <ActionButton variant="secondary" onPress={() => setShow(true)}>
            <LockKeyhole size={15} />
            Unlock
          </ActionButton>
        </div>
      </header>
      <div className="page-scroll">
        <main className="page-frame py-[var(--gutter)]">{children}</main>
      </div>
      <Dialog
        title="Unlock portfolio"
        open={show || !!next}
        onOpenChange={(v) => {
          if (!v) close();
        }}
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void unlock(false);
          }}
        >
          <Field
            label="Six-digit passcode"
            autoFocus
            type="password"
            autoComplete="current-password"
            inputMode="numeric"
            maxLength={6}
            disabled={busy}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
          {error && <Notice severity="error">{error}</Notice>}
          <ActionButton type="submit" isDisabled={busy || pin.length !== 6}>
            {busy ? 'Verifying…' : 'Unlock'}
          </ActionButton>
          {supported && (
            <ActionButton type="button" variant="secondary" isDisabled={busy} onPress={() => unlock(true)}>
              <Fingerprint size={18} />
              Use passkey
            </ActionButton>
          )}
          <ActionButton type="button" variant="ghost" onPress={close}>
            Cancel
          </ActionButton>
        </form>
      </Dialog>
    </div>
  );
}
