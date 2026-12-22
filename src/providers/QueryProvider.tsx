'use client';

import { defaultShouldDehydrateQuery, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { ReactNode, useState } from 'react';

// The provider accesses storage only after mount.
const createPersister = () => {
  return createAsyncStoragePersister({
    storage: {
      getItem: (key: string) => Promise.resolve(localStorage.getItem(key)),
      setItem: (key: string, value: string) => { localStorage.setItem(key, value); return Promise.resolve(); },
      removeItem: (key: string) => { localStorage.removeItem(key); return Promise.resolve(); },
    },
    key: 'alpha-query-cache',
  });
};

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Data is considered fresh for 30 seconds
        staleTime: 30 * 1000,
        // Cache is kept for 24 hours
        gcTime: 24 * 60 * 60 * 1000,
        // Retry failed requests up to 2 times
        retry: 2,
        // Don't refetch on window focus - freshness managed by staleTime + manual refresh
        refetchOnWindowFocus: false,
        // Don't refetch when first reconnecting (too aggressive)
        refetchOnReconnect: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

function getQueryClient() {
  if (typeof window === 'undefined') {
    // Server: always make a new query client
    return makeQueryClient();
  }
  // Browser: reuse existing query client
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => getQueryClient());

  const [persister] = useState(createPersister);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        // Persist small offline summaries only. Never serialize entire histories on a keystroke.
        dehydrateOptions: {
          shouldDehydrateQuery: query => {
            const [root, kind] = query.queryKey;
            return ((root === 'portfolio' && kind === 'holdings') ||
              (root === 'trades' && kind === 'mappings') ||
              (root === 'dashboard' && kind === 'contributors')) && defaultShouldDehydrateQuery(query);
          },
        },
        maxAge: 24 * 60 * 60 * 1000,
        buster: `summaries-v2-${process.env.NEXT_PUBLIC_APP_VERSION ?? 'v1'}`,
      }}
      onSuccess={() => queryClient.resumePausedMutations()}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
