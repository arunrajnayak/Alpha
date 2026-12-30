'use client';

import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { createPortal } from 'react-dom';
import { timings } from '@/lib/ui-motion';

export function Toast({
  open,
  duration = 5000,
  onClose,
  children,
}: {
  open: boolean;
  duration?: number | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const dismiss = useEffectEvent(onClose);
  useEffect(() => {
    if (!open || !duration) return;
    const timer = setTimeout(() => dismiss(), duration);
    return () => clearTimeout(timer);
  }, [open, duration]);
  if (typeof document === 'undefined' || !open) return null;
  return createPortal(
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: timings.panel }}
      className="fixed bottom-[calc(var(--sab)+var(--tab-height)+12px)] right-3 z-[1500] max-w-[min(30rem,calc(100vw-24px))] rounded-lg bg-card shadow-xl md:bottom-5"
    >
      {children}
    </motion.div>,
    document.body
  );
}

export function Disclosure({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className="min-w-0 overflow-hidden shrink-0"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: timings.panel, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
