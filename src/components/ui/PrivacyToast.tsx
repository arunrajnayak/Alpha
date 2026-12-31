'use client';

import { useEffect } from 'react';
import { useLiveData } from '@/context/LiveDataContext';
import { notify } from './toast';

/**
 * Forwards privacy unlock/lock notifications into the unified HeroUI Toast queue.
 */
export default function PrivacyToast() {
  const { privacyToast, closePrivacyToast } = useLiveData();

  useEffect(() => {
    if (!privacyToast.open || !privacyToast.message) return;
    if (privacyToast.severity === 'success') {
      notify.success(privacyToast.message, { timeout: 4000 });
    } else if (privacyToast.severity === 'error') {
      notify.error(privacyToast.message, { timeout: 4000 });
    } else {
      notify.info(privacyToast.message, { timeout: 4000 });
    }
    closePrivacyToast();
  }, [privacyToast.open, privacyToast.message, privacyToast.severity, closePrivacyToast]);

  return null;
}
