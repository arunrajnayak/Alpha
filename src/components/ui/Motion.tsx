'use client';

import { motion, useReducedMotion } from 'motion/react';
import { Camera, RefreshCw, Search } from 'lucide-react';
import { timings } from '@/lib/ui-motion';

// Controlled version of the Motion Primitives animated-background pattern.
// Scope IDs per surface so a mobile tab never animates into a desktop link.
export function Selection({ id, className }: { id: string; className: string }) {
  return <motion.span aria-hidden layoutId={id} initial={false}
    className={`pointer-events-none absolute -z-10 ${className}`}
    transition={{ duration: timings.selection, ease: 'easeOut' }} />;
}

// Animate UI-style line morph with the same timing as the drawer.
export function MenuGlyph({ open }: { open: boolean }) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : timings.panel, ease: 'easeOut' as const };
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeWidth="2">
      <motion.path initial={false} animate={{ d: open ? 'M5 5L19 19' : 'M3 6L21 6' }} transition={transition} />
      <motion.path d="M3 12L21 12" initial={false} animate={{ opacity: open ? 0 : 1 }} transition={transition} />
      <motion.path initial={false} animate={{ d: open ? 'M5 19L19 5' : 'M3 18L21 18' }} transition={transition} />
    </svg>
  );
}

const glyphs = { search: Search, refresh: RefreshCw, camera: Camera };

export function ActionGlyph({ name, busy = false }: { name: keyof typeof glyphs; busy?: boolean }) {
  const Icon = glyphs[name];
  return <Icon aria-hidden size={16} className={busy ? 'animate-spin' : `alpha-glyph alpha-${name}`} />;
}
