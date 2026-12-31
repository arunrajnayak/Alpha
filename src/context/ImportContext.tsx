'use client';

import { invalidatePortfolioData } from '@/hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { recordSymbolChanges } from '@/app/actions';
import { notify } from '@/components/ui/toast';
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

  const startImport = useCallback(async (formData: FormData, symbolMappings?: Record<string, string>) => {
    setIsImporting(true);
    const toastId = notify.info('Starting import...', { isLoading: true, timeout: 0 });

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
      
      while (true) {
          const { done, value } = await reader.read();
          
          if (value) {
              buffer += decoder.decode(value, { stream: true });
          }
          
          // Process all complete SSE messages in the buffer
          const lines = buffer.split('\n\n');
          // Keep the last partial line in buffer
          buffer = lines.pop() || '';

          for (const line of lines) {
              if (line.startsWith('data: ')) {
                  try {
                      const data = JSON.parse(line.slice(6));
                      if (data.message) {
                           notify.update(toastId, data.message, 'info', { isLoading: true, timeout: 0 });
                      }
                      if (data.done) {
                          importCompleted = true;
                      }
                      if (data.error) {
                          throw new Error(data.error);
                      }
                  } catch (e) {
                      importLogger.error("Failed to parse SSE message", e);
                  }
              }
          }
          
          if (done) break;
      }
      
      // Process any remaining data in buffer after stream ends
      if (buffer && buffer.startsWith('data: ')) {
          try {
              const data = JSON.parse(buffer.slice(6));
              if (data.message) {
                  notify.update(toastId, data.message, 'info', { isLoading: true, timeout: 0 });
              }
              if (data.done) {
                  importCompleted = true;
              }
              if (data.error) {
                  throw new Error(data.error);
              }
          } catch (e) {
              importLogger.error("Failed to parse final SSE message", e);
          }
      }
      
      if (!importCompleted) {
          importLogger.warn('Import stream ended without receiving done signal');
      }

      // 2. Record Symbol Changes (concurrently or after?)
      // Let's do it after to ensure base trades exist if needed (though mapping is independent)
      if (symbolMappings && Object.keys(symbolMappings).length > 0) {
        notify.update(toastId, 'Recording symbol changes...', 'info', { isLoading: true, timeout: 0 });
        await recordSymbolChanges(symbolMappings);
      }

      // 3. Force Client Refresh
      void invalidatePortfolioData(queryClient);
      router.refresh();

      notify.update(toastId, 'Import and recalculation complete!', 'success', { isLoading: false, timeout: 5000 });
    } catch (error: unknown) {
      importLogger.error('Import process failed:', error);
      const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
      notify.update(toastId, `Import failed: ${errorMessage}`, 'error', { isLoading: false, timeout: 6000 });
    } finally {
      setIsImporting(false);
    }
  }, [queryClient, router]);

  return (
    <ImportContext.Provider value={{ isImporting, startImport }}>
      {children}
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
