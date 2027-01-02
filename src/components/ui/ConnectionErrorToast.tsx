'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useLiveConnection, type ConnectionError } from '@/context/LiveDataContext';
import { notify } from './toast';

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

/**
 * Bridges connection/auth errors and OAuth redirects into the unified HeroUI Toast queue.
 */
export default function ConnectionErrorToast() {
  const { connectionError, clearConnectionError, refresh } = useLiveConnection();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hasHandledAuth = useSyncExternalStore(subscribeToAuthHandled, getAuthHandled, getAuthHandled);
  const activeToastId = useRef<string | null>(null);
  const lastSignature = useRef<string | null>(null);

  const authError = searchParams.get('auth_error');
  const authSuccess = searchParams.get('auth_success');

  const [mountTime] = useState(() => new Date());
  const urlError = useMemo((): ConnectionError | null => {
    if (authError) {
      return {
        type: 'token',
        message: decodeURIComponent(authError),
        timestamp: mountTime,
      };
    }
    return null;
  }, [authError, mountTime]);

  const currentError: ConnectionError | null = urlError || connectionError;

  useEffect(() => {
    if (authSuccess === 'true' && !hasHandledAuth) {
      setAuthHandled(true);
      clearConnectionError();
      router.replace('/', { scroll: false });
      refresh();
      notify.success('Successfully connected to Upstox!', { timeout: 5000 });
    }
  }, [authSuccess, hasHandledAuth, clearConnectionError, router, refresh]);

  useEffect(() => {
    if (!currentError) {
      if (activeToastId.current) {
        notify.close(activeToastId.current);
        activeToastId.current = null;
      }
      lastSignature.current = null;
      return;
    }

    const signature = `${currentError.type}:${currentError.message}`;
    if (signature === lastSignature.current) return;
    lastSignature.current = signature;

    if (activeToastId.current) {
      notify.close(activeToastId.current);
    }

    const isTokenError = currentError.type === 'token';
    const handleDismiss = () => {
      activeToastId.current = null;
      lastSignature.current = null;
      clearConnectionError();
      if (authError) router.replace('/', { scroll: false });
    };

    activeToastId.current = isTokenError
      ? notify.warning('Upstox Token Missing', {
          description:
            'Set UPSTOX_ANALYTICS_TOKEN in your environment variables to enable real-time market data.',
          timeout: 0,
          onClose: handleDismiss,
        })
      : notify.error('Connection Error', {
          description: currentError.message,
          timeout: 10000,
          actionLabel: 'Retry',
          onAction: () => {
            clearConnectionError();
            refresh();
          },
          onClose: handleDismiss,
        });
  }, [currentError, authError, clearConnectionError, router, refresh]);

  return null;
}
