'use client';

import { useEffect } from 'react';
import { Button } from '@heroui/react';
import { RefreshCw, TriangleAlert } from 'lucide-react';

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
    <div className="flex items-center justify-center min-h-[60vh] p-8">
      <div className="p-8 text-center bg-destructive/5 border border-destructive/20 rounded-2xl max-w-[480px] flex flex-col items-center gap-4">
        <TriangleAlert className="size-10 text-destructive" aria-hidden />
        <h2 className="text-lg font-semibold text-loss">Something went wrong</h2>
        <p className="text-sm text-muted-foreground">
          {error.message || 'An unexpected error occurred'}
        </p>
        <Button variant="outline" onPress={reset} className="mt-1">
          <RefreshCw className="size-4" aria-hidden />
          Try Again
        </Button>
      </div>
    </div>
  );
}
