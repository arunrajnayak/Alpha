'use client';

import { useEffect } from 'react';
import { Box, Typography, Button, Paper } from '@mui/material';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faExclamationTriangle, faRefresh } from '@fortawesome/free-solid-svg-icons';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[GlobalError]', error);
  }, [error]);

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        p: 4,
      }}
    >
      <Paper
        elevation={0}
        sx={{
          p: 4,
          textAlign: 'center',
          backgroundColor: 'color-mix(in srgb, var(--destructive) 5%, transparent)',
          border: '1px solid color-mix(in srgb, var(--destructive) 20%, transparent)',
          borderRadius: 2,
          maxWidth: 480,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 2,
        }}
      >
        <FontAwesomeIcon
          icon={faExclamationTriangle}
          style={{ fontSize: 40, color: 'var(--destructive)' }}
        />
        <Typography variant="h6" color="error">
          Something went wrong
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {error.message || 'An unexpected error occurred'}
        </Typography>
        <Button
          variant="outlined"
          color="primary"
          startIcon={<FontAwesomeIcon icon={faRefresh} />}
          onClick={reset}
          sx={{ mt: 1 }}
        >
          Try Again
        </Button>
      </Paper>
    </Box>
  );
}
