'use client';

import { Suspense } from 'react';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { RecomputeProvider } from '@/context/RecomputeContext';
import { ImportProvider } from '@/context/ImportContext';
import { LiveDataProvider } from '@/context/LiveDataContext';
import { QueryProvider } from '@/providers/QueryProvider';
import ConnectionErrorToast from '@/components/ui/ConnectionErrorToast';
import PinUnlockModal from '@/components/ui/PinUnlockModal';
import PrivacyToast from '@/components/ui/PrivacyToast';
import theme from '@/lib/theme';
import isPropValid from '@emotion/is-prop-valid';
import { MotionConfig } from 'framer-motion';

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
        <AppRouterCacheProvider>
        <ThemeProvider theme={theme}>
              <RecomputeProvider>
                <LiveDataProvider initialUnlockedUntil={initialUnlockedUntil}>
                  <ImportProvider>
                    <CssBaseline />
                    {children}
                    {/* Connection error toast - wrapped in Suspense for useSearchParams */}
                    <Suspense fallback={null}>
                      <ConnectionErrorToast />
                    </Suspense>
                    <PinUnlockModal />
                    <PrivacyToast />
                  </ImportProvider>
                </LiveDataProvider>
              </RecomputeProvider>
        </ThemeProvider>
      </AppRouterCacheProvider>
      </MotionConfig>
    </QueryProvider>
  );
}
