'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  CircularProgress,
  Typography,
} from '@mui/material';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFingerprint, faShieldHalved } from '@fortawesome/free-solid-svg-icons';
import { isBiometricRequirementEnabled } from '@/lib/biometrics';
import { useLiveData } from '@/context/LiveDataContext';

export default function BiometricSetupModal() {
  const {
    biometricModalOpen,
    closeBiometricModal,
    unlockPrivacy,
    isBiometricAvailable,
  } = useLiveData();

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pin, setPin] = useState('');
  const unlock = async (usePasskey: boolean) => {
    if (loading || (!usePasskey && pin.length !== 6)) return;
    setLoading(true);
    setErrorMessage(null);
    setPin('');
    try {
      await unlockPrivacy(usePasskey ? undefined : pin);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setErrorMessage(null);
    setPin('');
    closeBiometricModal();
  };

  return (
    <Dialog
      open={biometricModalOpen}
      onClose={handleClose}
      maxWidth="xs"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            background: 'linear-gradient(135deg, color-mix(in srgb, var(--muted) 95%, transparent) 0%, color-mix(in srgb, var(--card-alt) 95%, transparent) 100%)',
            border: '1px solid color-mix(in srgb, var(--accent-violet) 30%, transparent)',
            borderRadius: '16px',
            p: 1,
            color: 'var(--foreground)',
          },
        },
      }}
    >
      <DialogTitle sx={{ pb: 1, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <div className="w-10 h-10 rounded-xl bg-brand-highlight/20 text-brand-highlight-text flex items-center justify-center border border-brand-highlight/30">
          <FontAwesomeIcon icon={faFingerprint} className="w-5 h-5" />
        </div>
        <div>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'var(--highlight)' }}>
            Show portfolio values
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--axis)', display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <FontAwesomeIcon icon={faShieldHalved} className="w-3 h-3 text-gain" />
            Privacy protection
          </Typography>
        </div>
      </DialogTitle>

      <DialogContent sx={{ py: 2 }}>
        <TextField
          autoFocus fullWidth type="password" label="Six-digit passcode" margin="dense"
          value={pin} disabled={loading} autoComplete="current-password"
          slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6, pattern: '[0-9]{6}' } }}
          onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
          onKeyDown={e => { if (e.key === 'Enter') void unlock(false); }}
        />

        {errorMessage && (
          <div className="mt-3 p-2.5 rounded-lg bg-negative/10 border border-negative/30 text-negative-light text-xs">
            {errorMessage}
          </div>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Button
          variant="contained"
          fullWidth
          onClick={() => unlock(false)}
          disabled={loading || pin.length !== 6}
          sx={{
            background: 'linear-gradient(135deg, var(--accent-violet) 0%, var(--accent-indigo) 100%)',
            color: 'var(--highlight)',
            fontWeight: 600,
            py: 1,
            textTransform: 'none',
            borderRadius: '10px',
            '&:hover': {
              background: 'linear-gradient(135deg, var(--brand-highlight-strong) 0%, var(--brand-secondary-strong) 100%)',
            },
          }}
        >
          {loading ? (
            <CircularProgress size={18} sx={{ color: 'var(--highlight)' }} />
          ) : (
            'Unlock'
          )}
        </Button>

        <div className="flex w-full gap-2 mt-1">
          {isBiometricAvailable && isBiometricRequirementEnabled() && <Button
            variant="text"
            fullWidth
            onClick={() => unlock(true)}
            disabled={loading}
            sx={{
              color: 'var(--axis)',
              fontSize: '0.75rem',
              textTransform: 'none',
              '&:hover': { color: 'var(--foreground)' },
            }}
          >
            Touch ID / Fingerprint
          </Button>}

          <Button
            variant="text"
            fullWidth
            onClick={handleClose}
            disabled={loading}
            sx={{
              color: 'var(--axis-secondary)',
              fontSize: '0.75rem',
              textTransform: 'none',
              '&:hover': { color: 'var(--axis)' },
            }}
          >
            Cancel
          </Button>
        </div>
      </DialogActions>
    </Dialog>
  );
}
