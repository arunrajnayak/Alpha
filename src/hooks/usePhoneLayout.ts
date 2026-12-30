'use client';

import useMediaQuery from '@mui/material/useMediaQuery';

// Match Tailwind max-md, including fractional viewport widths at browser zoom.
export function usePhoneLayout() {
  return useMediaQuery('(width < 48rem)');
}
