import type { ReactNode } from 'react';

export function SummaryGrid({ children, privacyMode }: { children: ReactNode; privacyMode?: boolean }) {
  return <div className={`alpha-group panel-grid grid-cols-1 ${privacyMode ? 'md:grid-cols-2' : 'md:grid-cols-3'} h-full max-sm:[&>*]:min-h-[130px] sm:max-md:[&>*]:min-h-36`}>{children}</div>;
}
