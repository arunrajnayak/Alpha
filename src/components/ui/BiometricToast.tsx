'use client';

import { useLiveData } from '@/context/LiveDataContext';
import { Snackbar, Alert } from '@mui/material';

export default function BiometricToast() {
  const { biometricToast, closeBiometricToast } = useLiveData();

  return (
    <Snackbar
      open={biometricToast.open}
      autoHideDuration={4000}
      onClose={closeBiometricToast}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
    >
      <Alert
        onClose={closeBiometricToast}
        severity={biometricToast.severity}
        variant="filled"
        sx={{
          borderRadius: '12px',
          fontWeight: 500,
          boxShadow: '0 8px 32px color-mix(in srgb, var(--overlay) 40%, transparent)',
          ...(biometricToast.severity === 'success' && {
            bgcolor: 'var(--success-strong)',
            color: 'var(--success-foreground)',
          }),
          ...(biometricToast.severity === 'error' && {
            bgcolor: 'var(--negative-strong)',
            color: 'var(--destructive-foreground)',
          }),
        }}
      >
        {biometricToast.message}
      </Alert>
    </Snackbar>
  );
}
