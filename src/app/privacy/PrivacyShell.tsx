'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Navigation } from '@/components/layout/Header';
import MobileBottomNav from '@/components/layout/MobileBottomNav';
import { clearPrivateData } from '@/lib/biometrics';
import Unlock from '../unlock/Unlock';

export default function PrivacyShell({ path, children }: { path: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }
  useEffect(() => {
    clearPrivateData();
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    if (path !== '/' && path !== '/market') return;
    const timer = setInterval(() => {
      if (!document.hidden && !dialog.current?.open) router.refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [path, router]);
  return <div className="flex flex-col h-dvh overflow-hidden" data-privacy="masked">
    <Navigation pathname={path} privacyMode togglePrivacy={show} />
    <div className="page-scroll scroll-smooth">
      <main className="page-frame py-[var(--gutter)] page-stack">
        <div className="flex justify-between items-center text-sm text-subtle">
          <span>Privacy mode</span>
          <button className="text-brand-highlight-text font-semibold" onClick={show}>Unlock portfolio</button>
        </div>
        {children}
      </main>
    </div>
    <MobileBottomNav privacyPath={path} />
    <dialog ref={dialog} aria-label="Unlock portfolio" className="m-auto rounded-3xl bg-transparent backdrop:bg-black/70"
      onClose={() => setOpen(false)}>
      {open && <Unlock indices={[]} close={() => dialog.current?.close()} />}
    </dialog>
  </div>;
}
