import type { ReactNode } from 'react';

export function DatabaseToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1.5 p-2 min-[370px]:grid-cols-[minmax(0,1fr)_auto]
      min-[370px]:max-sm:[&>:nth-child(2)]:col-span-full min-[370px]:max-sm:[&>:nth-child(2)]:row-start-2
      sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] md:gap-2 md:p-3">
      {children}
    </div>
  );
}
