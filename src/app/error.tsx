'use client';

import { ActionButton } from '@/components/ui/Controls';
import { useEffect } from 'react';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faExclamationTriangle, faRefresh } from '@fortawesome/free-solid-svg-icons';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[GlobalError]', error);
  }, [error]);

  return (
    <div className="grid place-items-center gap-2 p-6 text-center">
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center">
        <FontAwesomeIcon icon={faExclamationTriangle} style={{ fontSize: 40, color: 'var(--destructive)' }} />
        <div className="text-lg font-bold text-loss">Something went wrong</div>
        <div className="text-sm text-muted-foreground">{error.message || 'An unexpected error occurred'}</div>
        <ActionButton className="gap-2 border border-border" onPress={reset}>
          {<FontAwesomeIcon icon={faRefresh} />}
          Try Again
        </ActionButton>
      </div>
    </div>
  );
}
