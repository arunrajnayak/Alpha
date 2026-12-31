'use client';

import { Suspense } from 'react';
import { Toast } from '@heroui/react';
import isPropValid from '@emotion/is-prop-valid';
import { MotionConfig } from 'motion/react';
import { RecomputeProvider } from '@/context/RecomputeContext';
import { ImportProvider } from '@/context/ImportContext';
import { LiveDataProvider } from '@/context/LiveDataContext';
import { QueryProvider } from '@/providers/QueryProvider';
import ConnectionErrorToast from '@/components/ui/ConnectionErrorToast';
import PinUnlockModal from '@/components/ui/PinUnlockModal';
import PrivacyToast from '@/components/ui/PrivacyToast';

export function Providers({
  children,
  initialUnlockedUntil = 0,
}: {
  children: React.ReactNode;
  initialUnlockedUntil?: number;
}) {
  return (
    <QueryProvider>
      <MotionConfig reducedMotion="never" isValidProp={isPropValid}>
        <RecomputeProvider>
          <LiveDataProvider initialUnlockedUntil={initialUnlockedUntil}>
            <ImportProvider>
              {children}
              {/* Connection error toast - wrapped in Suspense for useSearchParams */}
              <Suspense fallback={null}>
                <ConnectionErrorToast />
              </Suspense>
              <PinUnlockModal />
              <PrivacyToast />
              <Toast.Provider placement="bottom" maxVisibleToasts={3} />
            </ImportProvider>
          </LiveDataProvider>
        </RecomputeProvider>
      </MotionConfig>
    </QueryProvider>
  );
}
