'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Dialog, CircularProgress } from '@mui/material';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock, faCheck, faXmark, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { useLiveData } from '@/context/LiveDataContext';

const LENGTH = 4;
const EMPTY = ['', '', '', ''];

export default function PinUnlockModal() {
  const { pinModalOpen, closePinModal, unlockPrivacy } = useLiveData();
  return (
    <Dialog
      open={pinModalOpen}
      onClose={closePinModal}
      maxWidth={false}
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: 'color-mix(in srgb, var(--background) 72%, transparent)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          },
        },
        paper: {
          sx: {
            width: 'min(calc(100vw - 32px), 380px)',
            margin: 2,
            borderRadius: '22px',
            overflow: 'hidden',
            position: 'relative',
            background:
              'radial-gradient(ellipse 90% 55% at 50% -10%, color-mix(in srgb, var(--accent-violet) 22%, transparent), transparent 70%), linear-gradient(180deg, color-mix(in srgb, var(--card) 96%, transparent) 0%, color-mix(in srgb, var(--card-alt) 98%, transparent) 100%)',
            border: '1px solid color-mix(in srgb, var(--accent-violet) 28%, var(--border))',
            boxShadow:
              '0 24px 64px color-mix(in srgb, var(--overlay) 70%, transparent), 0 0 0 1px color-mix(in srgb, var(--highlight) 4%, transparent) inset',
            color: 'var(--foreground)',
          },
        },
      }}
    >
      {pinModalOpen && (
        <PinModalContent closePinModal={closePinModal} unlockPrivacy={unlockPrivacy} />
      )}
    </Dialog>
  );
}

function PinModalContent({
  closePinModal,
  unlockPrivacy,
}: {
  closePinModal: () => void;
  unlockPrivacy: (pin: string) => Promise<void>;
}) {
  const [digits, setDigits] = useState<string[]>(EMPTY);
  const [revealDigits, setRevealDigits] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const submittingRef = useRef(false);

  const focusBox = useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(LENGTH - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  }, []);

  // Focus first box when modal mounts
  useEffect(() => {
    const timer = window.setTimeout(() => focusBox(0), 60);
    return () => window.clearTimeout(timer);
  }, [focusBox]);

  const handleClose = useCallback(() => {
    if (loading || success) return;
    closePinModal();
  }, [loading, success, closePinModal]);

  const submitPin = useCallback(
    async (pinValue: string) => {
      if (submittingRef.current || pinValue.length !== LENGTH) return;
      submittingRef.current = true;
      setLoading(true);
      setErrorMessage(null);
      try {
        await unlockPrivacy(pinValue);
        setLoading(false);
        setSuccess(true);
        // Brief emerald check confirmation before modal closes smoothly
        window.setTimeout(() => {
          closePinModal();
        }, 280);
      } catch (error) {
        setLoading(false);
        setDigits(EMPTY);
        setErrorMessage(error instanceof Error ? error.message : 'Incorrect PIN. Please try again.');
        setShakeKey((k) => k + 1);
        submittingRef.current = false;
        window.setTimeout(() => focusBox(0), 40);
      }
    },
    [unlockPrivacy, closePinModal, focusBox]
  );

  const handleChange = (index: number, raw: string) => {
    if (loading || success) return;
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    setErrorMessage(null);

    // Handle multi-digit paste or fast typing into a single box
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < cleaned.length && index + i < LENGTH; i++) {
        next[index + i] = cleaned[i];
      }
      setDigits(next);
      const nextPin = next.join('');
      if (nextPin.length === LENGTH && next.every(Boolean)) {
        void submitPin(nextPin);
      } else {
        const nextEmpty = next.findIndex((d, i) => i >= index && !d);
        focusBox(nextEmpty === -1 ? LENGTH - 1 : nextEmpty);
      }
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);

    if (index < LENGTH - 1) {
      focusBox(index + 1);
    } else if (next.every(Boolean)) {
      void submitPin(next.join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (loading || success) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      setErrorMessage(null);
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        setDigits(next);
        focusBox(index - 1);
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight' && index < LENGTH - 1) {
      e.preventDefault();
      focusBox(index + 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pinValue = digits.join('');
      if (pinValue.length === LENGTH) {
        void submitPin(pinValue);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (loading || success) return;
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH);
    if (!pasted) return;
    setErrorMessage(null);
    const next = [...EMPTY];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    if (pasted.length === LENGTH) {
      void submitPin(next.join(''));
    } else {
      focusBox(pasted.length);
    }
  };

  const pinValue = digits.join('');
  const isComplete = pinValue.length === LENGTH;

  return (
      <div className="relative px-7 pt-7 pb-6 flex flex-col items-center">
        {/* Close button */}
        <button
          type="button"
          onClick={handleClose}
          disabled={loading || success}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-glass-fill transition-colors cursor-pointer disabled:opacity-40"
        >
          <FontAwesomeIcon icon={faXmark} className="w-4 h-4" />
        </button>

        {/* Glowing icon badge */}
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.2 }}
          className={`w-14 h-14 rounded-2xl flex items-center justify-center border mb-4 transition-all duration-200 ${
            success
              ? 'bg-success/15 border-success/40 text-gain shadow-[0_0_28px_color-mix(in_srgb,_var(--success)_35%,_transparent)]'
              : errorMessage
              ? 'bg-destructive/15 border-destructive/40 text-loss shadow-[0_0_24px_color-mix(in_srgb,_var(--destructive)_25%,_transparent)]'
              : 'bg-brand-highlight/15 border-brand-highlight/35 text-brand-highlight-light shadow-[0_0_28px_color-mix(in_srgb,_var(--accent-violet)_30%,_transparent)]'
          }`}
        >
          {loading ? (
            <CircularProgress size={22} thickness={4.5} sx={{ color: 'var(--brand-highlight-light)' }} />
          ) : success ? (
            <FontAwesomeIcon icon={faCheck} className="w-6 h-6" />
          ) : (
            <FontAwesomeIcon icon={faLock} className="w-5 h-5" />
          )}
        </motion.div>

        {/* Title & subtitle */}
        <h2 className="text-xl font-bold tracking-tight text-highlight">
          {success ? 'Unlocked' : 'Unlock Portfolio'}
        </h2>
        <p className="text-xs text-muted-foreground mt-1 text-center">
          Enter your 4-digit PIN to show hidden values
        </p>

        {/* 4 OTP-style digit boxes */}
        <motion.div
          key={shakeKey}
          animate={shakeKey > 0 ? { x: [0, -10, 10, -7, 7, -3, 3, 0] } : { x: 0 }}
          transition={{ duration: 0.42, ease: 'easeOut' }}
          className="flex items-center justify-center gap-3.5 mt-7 w-full"
        >
          {digits.map((digit, index) => {
            const filled = Boolean(digit);
            return (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type={revealDigits ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={LENGTH}
                disabled={loading || success}
                value={digit}
                aria-label={`PIN digit ${index + 1}`}
                onChange={(e) => handleChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                onFocus={(e) => e.currentTarget.select()}
                className={`w-14 h-16 rounded-2xl text-center font-mono text-2xl font-bold tabular-nums outline-none transition-all duration-150 select-none disabled:opacity-60 ${
                  errorMessage
                    ? 'bg-destructive/10 border border-destructive/60 text-loss focus:ring-2 focus:ring-destructive/40'
                    : success
                    ? 'bg-success/10 border border-success/60 text-gain'
                    : filled
                    ? 'bg-background/90 border border-brand-highlight/60 text-highlight shadow-[0_0_14px_color-mix(in_srgb,_var(--accent-violet)_18%,_transparent)] focus:border-brand-highlight focus:ring-2 focus:ring-brand-highlight/40'
                    : 'bg-background/70 border border-border text-highlight hover:border-brand-highlight/40 focus:bg-background focus:border-brand-highlight focus:ring-2 focus:ring-brand-highlight/40 focus:shadow-[0_0_18px_color-mix(in_srgb,_var(--accent-violet)_24%,_transparent)]'
                }`}
              />
            );
          })}
        </motion.div>

        {/* Subtle show/hide digits toggle */}
        <button
          type="button"
          onClick={() => setRevealDigits((r) => !r)}
          disabled={loading || success}
          className="mt-3.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-dim hover:text-muted-foreground transition-colors cursor-pointer disabled:opacity-40"
        >
          <FontAwesomeIcon icon={revealDigits ? faEyeSlash : faEye} className="w-3 h-3" />
          {revealDigits ? 'Hide digits' : 'Show digits'}
        </button>

        {/* Inline error feedback */}
        <AnimatePresence mode="wait">
          {errorMessage && (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              role="alert"
              className="mt-3 w-full px-3.5 py-2 rounded-xl bg-destructive/10 border border-destructive/30 text-negative-light text-xs font-medium text-center"
            >
              {errorMessage}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary action */}
        <button
          type="button"
          onClick={() => void submitPin(pinValue)}
          disabled={!isComplete || loading || success}
          className="mt-5 w-full h-11 rounded-xl font-semibold text-sm text-highlight transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 bg-gradient-to-r from-brand-highlight via-accent-indigo to-primary hover:brightness-110 active:scale-[0.985] shadow-[0_6px_22px_color-mix(in_srgb,_var(--accent-violet)_32%,_transparent)] disabled:shadow-none flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <CircularProgress size={16} thickness={5} sx={{ color: 'var(--highlight)' }} />
              Verifying…
            </>
          ) : success ? (
            <>
              <FontAwesomeIcon icon={faCheck} className="w-3.5 h-3.5" />
              Unlocked
            </>
          ) : (
            'Unlock'
          )}
        </button>

        {/* Secondary cancel */}
        <button
          type="button"
          onClick={handleClose}
          disabled={loading || success}
          className="mt-2 w-full h-9 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-glass-fill transition-colors cursor-pointer disabled:opacity-40"
        >
          Cancel
        </button>
      </div>
  );
}
