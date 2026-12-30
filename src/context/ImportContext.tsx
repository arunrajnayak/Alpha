'use client';

import { Toast } from '@/components/ui/Feedback';
import { Notice } from '@/components/ui/Notice';
import { invalidatePortfolioData } from '@/hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { recordSymbolChanges } from '@/app/actions';

import { logger } from '@/lib/logger';

const importLogger = logger.scope('Import');

interface ImportContextType {
  isImporting: boolean;
  startImport: (formData: FormData, symbolMappings?: Record<string, string>) => Promise<void>;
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
    async (formData: FormData, symbolMappings?: Record<string, string>) => {
      setIsImporting(true);
      setSnackbar({
        open: true,
        message: 'Starting import...',
        severity: 'info',
      });

      try {
        // 1. Start streaming import via API
        const response = await fetch('/api/import', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok || !response.body) {
          throw new Error(`Import failed: ${response.statusText}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        let importCompleted = false;

        function handleEvent(line: string) {
          if (!line.startsWith('data: ')) return;
          const data = JSON.parse(line.slice(6));
          if (data.error) throw new Error(data.error);
          if (data.message) setSnackbar((prev) => ({ ...prev, open: true, message: data.message }));
          if (data.done) importCompleted = true;
        }

        while (true) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split(/\r?\n\r?\n/);
          buffer = lines.pop() ?? '';
          for (const line of lines) handleEvent(line);
          if (done) break;
        }
        handleEvent(buffer);
        if (!importCompleted) throw new Error('Import ended before confirmation. Check your trades before retrying.');

        if (symbolMappings && Object.keys(symbolMappings).length > 0) {
          setSnackbar((prev) => ({ ...prev, message: 'Recording symbol changes...' }));
          await recordSymbolChanges(symbolMappings);
        }

        // 3. Force Client Refresh
        void invalidatePortfolioData(queryClient);
        router.refresh();

        setSnackbar({
          open: true,
          message: `Import and recalculation complete!`,
          severity: 'success',
        });
      } catch (error: unknown) {
        importLogger.error('Import process failed:', error);
        const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
        setSnackbar({
          open: true,
          message: `Import failed: ${errorMessage}`,
          severity: 'error',
        });
      } finally {
        setIsImporting(false);
      }
    },
    [queryClient, router]
  );

  return (
    <ImportContext.Provider value={{ isImporting, startImport }}>
      {children}
      <Toast open={snackbar.open} onClose={handleCloseSnackbar} duration={6000}>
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
