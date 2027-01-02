import type { ReactNode } from 'react';

export function SummaryGrid({ children, privacyMode }: { children: ReactNode; privacyMode?: boolean }) {
  return (
    <div
      className={`panel-grid grid-cols-2 h-full md:max-lg:[&>*]:min-h-36
        max-md:[&>*]:min-h-24 max-md:[&>:last-child]:col-span-full max-md:[&>:last-child]:min-h-[116px] ${
        privacyMode ? 'md:grid-cols-3' : 'lg:grid-cols-4 max-md:[&>:first-child]:col-span-full max-md:[&>:first-child]:min-h-[116px]'
      }`}
    >
      {children}
    </div>
  );
}
