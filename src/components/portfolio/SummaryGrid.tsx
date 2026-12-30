import type { ReactNode } from 'react';

export function SummaryGrid({ children }: { children: ReactNode }) {
  return <div className="panel-grid grid-cols-1 md:grid-cols-3 h-full">{children}</div>;
}
