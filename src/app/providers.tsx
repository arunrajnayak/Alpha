'use client';

import { Suspense } from 'react';
import { RecomputeProvider } from '@/context/RecomputeContext';
import { ImportProvider } from '@/context/ImportContext';
import { LiveDataProvider } from '@/context/LiveDataContext';
import { QueryProvider } from '@/providers/QueryProvider';
import ConnectionErrorToast from '@/components/ui/ConnectionErrorToast';
import isPropValid from '@emotion/is-prop-valid';
import { MotionConfig } from 'motion/react';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <MotionConfig reducedMotion="user" isValidProp={isPropValid}>
        <RecomputeProvider>
          <LiveDataProvider>
            <ImportProvider>
              {children}
              {/* Connection error toast - wrapped in Suspense for useSearchParams */}
              <Suspense fallback={null}>
                <ConnectionErrorToast />
              </Suspense>
            </ImportProvider>
          </LiveDataProvider>
        </RecomputeProvider>
      </MotionConfig>
    </QueryProvider>
  );
}
