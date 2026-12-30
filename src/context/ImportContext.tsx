'use client';

import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { invalidatePortfolioData } from '@/hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { readImportResult } from '@/lib/import-stream';

import { logger } from '@/lib/logger';

const importLogger = logger.scope('Import');

interface ImportContextType {
  isImporting: boolean;
  startImport: (formData: FormData) => Promise<boolean>;
}

const ImportContext = createContext<ImportContextType | undefined>(undefined);

export function ImportProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [isImporting, setIsImporting] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({
    open: false,
    message: '',
    severity: 'info',
  });

  const handleCloseSnackbar = () => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const startImport = useCallback(
    async (formData: FormData) => {
      setIsImporting(true);
      setSnackbar({
        open: true,
        message: 'Starting import...',
        severity: 'info',
      });

      try {
        const response = await fetch('/api/import', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok || !response.body) {
          throw new Error(`Import failed: ${response.statusText}`);
        }

        const { count, refreshed } = await readImportResult(response.body, (message) => {
          setSnackbar((prev) => ({ ...prev, open: true, message }));
        });
        setSnackbar({
          open: true,
          message: !refreshed
            ? 'Trades saved. Recompute snapshots in Settings. Do not import again.'
            : count
              ? `Imported ${count} trades`
              : 'No new trades',
          severity: refreshed ? 'success' : 'error',
        });
        return true;
      } catch (error) {
        importLogger.error('Import process failed:', error);
        setSnackbar({
          open: true,
          message: 'Import unconfirmed. Check your trades before retrying.',
          severity: 'error',
        });
        return false;
      } finally {
        setIsImporting(false);
        // A disconnected client may have missed the commit event.
        void invalidatePortfolioData(queryClient);
        router.refresh();
      }
    },
    [queryClient, router]
  );

  return (
    <ImportContext.Provider value={{ isImporting, startImport }}>
      {children}
      <Toast open={snackbar.open} onClose={handleCloseSnackbar} duration={isImporting ? null : 6000}>
        <Notice severity={snackbar.severity} onClose={handleCloseSnackbar}>
          {snackbar.message}
        </Notice>
      </Toast>
    </ImportContext.Provider>
  );
}

export function useImport() {
  const context = useContext(ImportContext);
  if (context === undefined) {
    throw new Error('useImport must be used within an ImportProvider');
  }
  return context;
}
