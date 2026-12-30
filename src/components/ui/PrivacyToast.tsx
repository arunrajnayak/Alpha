'use client';

import { useLiveData } from '@/context/LiveDataContext';
import { Snackbar, Alert } from '@mui/material';

export default function PrivacyToast() {
  const { privacyToast, closePrivacyToast } = useLiveData();

  return (
    <Snackbar
      open={privacyToast.open}
      autoHideDuration={4000}
      onClose={closePrivacyToast}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
    >
      <Alert
        onClose={closePrivacyToast}
        severity={privacyToast.severity}
        variant="filled"
        sx={{
          borderRadius: '12px',
          fontWeight: 500,
          boxShadow: '0 8px 32px color-mix(in srgb, var(--overlay) 40%, transparent)',
          ...(privacyToast.severity === 'success' && {
            bgcolor: 'var(--success-strong)',
            color: 'var(--success-foreground)',
          }),
          ...(privacyToast.severity === 'error' && {
            bgcolor: 'var(--negative-strong)',
            color: 'var(--destructive-foreground)',
          }),
        }}
      >
        {privacyToast.message}
      </Alert>
    </Snackbar>
  );
}
