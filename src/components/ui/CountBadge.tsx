import type { ReactNode } from 'react';

export default function CountBadge({ children, pending = false }: { children: ReactNode; pending?: boolean }) {
  return (
    <span
      aria-busy={pending || undefined}
      className="relative inline-flex min-w-5 items-center justify-center rounded-full bg-current/12 px-1.5 py-0.5 align-middle text-[11px] font-semibold leading-3.5 tracking-normal whitespace-nowrap tabular-nums"
    >
      <span className={pending ? 'opacity-0' : undefined}>{children}</span>
      {pending && <span aria-hidden="true" className="absolute">…</span>}
    </span>
  );
}
