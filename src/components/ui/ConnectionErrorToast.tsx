'use client';

import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { ActionButton } from '@/components/ui/Controls';
import { RefreshCw } from 'lucide-react';
import { useMemo, useCallback, useSyncExternalStore } from 'react';
import { useLiveData, ConnectionError } from '@/context/LiveDataContext';

import { useSearchParams, useRouter } from 'next/navigation';

// Simple external store for tracking if auth was handled
let authHandled = false;
const listeners = new Set<() => void>();

function subscribeToAuthHandled(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function getAuthHandled() {
  return authHandled;
}

function setAuthHandled(value: boolean) {
  authHandled = value;
  listeners.forEach((l) => l());
}

export default function ConnectionErrorToast() {
  const { connectionError, clearConnectionError, refresh } = useLiveData();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Use external store for auth handled state
  const hasHandledAuth = useSyncExternalStore(subscribeToAuthHandled, getAuthHandled, getAuthHandled);

  // Get URL params
  const authError = searchParams.get('auth_error');
  const authSuccess = searchParams.get('auth_success');

  // Memoize the error from URL params
  const urlError = useMemo((): ConnectionError | null => {
    if (authError) {
      return {
        type: 'token',
        message: decodeURIComponent(authError),
        timestamp: new Date(),
      };
    }
    return null;
  }, [authError]);

  // Derive current error - URL error takes precedence
  const currentError: ConnectionError | null = urlError || connectionError;

  // Derive open states
  const isErrorOpen = !!currentError;
  const isSuccessOpen = authSuccess === 'true' && !hasHandledAuth;

  const handleClose = useCallback(
    (_event?: React.SyntheticEvent | Event | null, reason?: string) => {
      if (reason === 'clickaway') return;
      clearConnectionError();
      if (authError) {
        router.replace('/live/full', { scroll: false });
      }
    },
    [clearConnectionError, authError, router]
  );

  const handleSuccessClose = useCallback(() => {
    setAuthHandled(true);
    clearConnectionError();
    router.replace('/live/full', { scroll: false });
    refresh();
  }, [clearConnectionError, router, refresh]);

  const handleRetry = useCallback(() => {
    clearConnectionError();
    refresh();
  }, [clearConnectionError, refresh]);

  // Success toast
  if (isSuccessOpen) {
    return (
      <Toast open={true} onClose={handleSuccessClose} duration={5000}>
        <Notice severity="success" onClose={handleSuccessClose}>
          Successfully connected to Upstox!
        </Notice>
      </Toast>
    );
  }

  // Error toast
  if (!isErrorOpen || !currentError) return null;

  const isTokenError = currentError.type === 'token';
  const errorTitle = isTokenError ? 'Upstox Token Missing' : 'Connection Error';

  return (
    <Toast open={true} onClose={handleClose} duration={isTokenError ? null : 10000}>
      <Notice severity="warning" onClose={handleClose}>
        <div className="flex flex-col gap-2">
          <div className="font-semibold">{errorTitle}</div>
          <div className="text-sm opacity-90">
            {isTokenError
              ? 'Set UPSTOX_ANALYTICS_TOKEN in your environment variables to enable real-time market data.'
              : currentError.message}
          </div>
          {!isTokenError && (
            <div className="flex gap-2 mt-1">
              <ActionButton className="gap-2 border border-border" onPress={handleRetry}>
                <RefreshCw size={16} />
                Retry
              </ActionButton>
            </div>
          )}
        </div>
      </Notice>
    </Toast>
  );
}
