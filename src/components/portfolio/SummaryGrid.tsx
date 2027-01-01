import type { ReactNode } from 'react';
import { RevealGroup } from '@/components/ui/MotionPrimitives';

export function SummaryGrid({ children, privacyMode }: { children: ReactNode; privacyMode?: boolean }) {
  return (
    <RevealGroup
      immediate
      className={`panel-grid grid-cols-1 ${
        privacyMode ? 'md:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'
      } h-full max-sm:[&>*]:min-h-[130px] sm:max-lg:[&>*]:min-h-36`}
    >
      {children}
    </RevealGroup>
  );
}
