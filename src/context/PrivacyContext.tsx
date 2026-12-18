'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  isDesktopDevice,
  isBiometricSupported,
  isBiometricEnrolled,
  isBiometricRequirementEnabled,
  isTabSessionVerified,
  setTabSessionVerified,
  getStoredTabPrivacyMode,
  setStoredTabPrivacyMode,
  registerBiometric,
  verifyBiometric,
  type BiometricResult,
} from '@/lib/biometrics';

export interface BiometricToastState {
  open: boolean;
  message: string;
  severity: 'success' | 'error' | 'info';
}

export interface PrivacyContextType {
  privacyMode: boolean;
  togglePrivacy: () => Promise<void> | void;
  biometricModalOpen: boolean;
  closeBiometricModal: () => void;
  handleRegisterBiometric: () => Promise<BiometricResult>;
  handleUnlockWithoutBiometric: () => void;
  isBiometricAvailable: boolean;
  isBiometricConfigured: boolean;
  biometricToast: BiometricToastState;
  closeBiometricToast: () => void;
}

const PrivacyContext = createContext<PrivacyContextType | undefined>(undefined);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [privacyMode, setPrivacyModeState] = useState(true);
  const [biometricModalOpen, setBiometricModalOpen] = useState(false);
  const [isBiometricAvailable, setIsBiometricAvailable] = useState(false);
  const [isBiometricConfigured, setIsBiometricConfigured] = useState(false);
  const [biometricToast, setBiometricToast] = useState<BiometricToastState>({
    open: false,
    message: '',
    severity: 'info',
  });

  useEffect(() => {
    const tabPrivacy = getStoredTabPrivacyMode();
    if (tabPrivacy !== null) {
      setPrivacyModeState(tabPrivacy);
    } else {
      setPrivacyModeState(true);
      setStoredTabPrivacyMode(true);
    }

    if (isDesktopDevice()) {
      isBiometricSupported().then(supported => {
        setIsBiometricAvailable(supported);
        setIsBiometricConfigured(isBiometricEnrolled());
      });
    }
  }, []);

  const closeBiometricModal = useCallback(() => {
    setBiometricModalOpen(false);
  }, []);

  const handleRegisterBiometric = useCallback(async (): Promise<BiometricResult> => {
    const result = await registerBiometric();
    if (result.success) {
      setIsBiometricConfigured(true);
      setBiometricModalOpen(false);
      setPrivacyModeState(false);
      setStoredTabPrivacyMode(false);
      setBiometricToast({
        open: true,
        message: 'Fingerprint registered. Privacy mode turned off.',
        severity: 'success',
      });
    }
    return result;
  }, []);

  const handleUnlockWithoutBiometric = useCallback(() => {
    setTabSessionVerified(true);
    setBiometricModalOpen(false);
    setPrivacyModeState(false);
    setStoredTabPrivacyMode(false);
  }, []);

  const closeBiometricToast = useCallback(() => {
    setBiometricToast(prev => ({ ...prev, open: false }));
  }, []);

  const togglePrivacy = useCallback(async () => {
    if (!privacyMode) {
      setPrivacyModeState(true);
      setStoredTabPrivacyMode(true);
      return;
    }

    if (!isDesktopDevice()) {
      setPrivacyModeState(false);
      setStoredTabPrivacyMode(false);
      return;
    }

    if (isTabSessionVerified()) {
      setPrivacyModeState(false);
      setStoredTabPrivacyMode(false);
      return;
    }

    const enrolled = isBiometricEnrolled();
    const requirementEnabled = isBiometricRequirementEnabled();

    if (enrolled && requirementEnabled) {
      const result = await verifyBiometric();
      if (result.success) {
        setPrivacyModeState(false);
        setStoredTabPrivacyMode(false);
        setBiometricToast({
          open: true,
          message: 'Fingerprint verified. Privacy mode turned off.',
          severity: 'success',
        });
      } else if (!result.cancelled) {
        setBiometricToast({
          open: true,
          message: result.error || 'Fingerprint verification failed.',
          severity: 'error',
        });
      }
      return;
    }

    const supported = await isBiometricSupported();
    if (supported && !enrolled) {
      setBiometricModalOpen(true);
      return;
    }

    setTabSessionVerified(true);
    setPrivacyModeState(false);
    setStoredTabPrivacyMode(false);
  }, [privacyMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        const target = e.target as HTMLElement | null;
        if (target) {
          const tagName = target.tagName;
          if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || target.isContentEditable) {
            return;
          }
        }
        e.preventDefault();
        togglePrivacy();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePrivacy]);

  const value = useMemo<PrivacyContextType>(
    () => ({
      privacyMode,
      togglePrivacy,
      biometricModalOpen,
      closeBiometricModal,
      handleRegisterBiometric,
      handleUnlockWithoutBiometric,
      isBiometricAvailable,
      isBiometricConfigured,
      biometricToast,
      closeBiometricToast,
    }),
    [
      privacyMode,
      togglePrivacy,
      biometricModalOpen,
      closeBiometricModal,
      handleRegisterBiometric,
      handleUnlockWithoutBiometric,
      isBiometricAvailable,
      isBiometricConfigured,
      biometricToast,
      closeBiometricToast,
    ]
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy() {
  const context = useContext(PrivacyContext);
  if (context === undefined) {
    throw new Error('usePrivacy must be used within a PrivacyProvider');
  }
  return context;
}
