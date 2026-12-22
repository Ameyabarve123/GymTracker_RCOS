import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { Platform } from 'react-native';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** How long saved data may be shown at launch while fresh data loads. */
const CACHE_AGE = 7 * DAY;

/** Change this whenever the shape of any cached query changes, so old saved data is dropped. */
const CACHE_VERSION = '1';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The app updates its own cache after every change, so refetching sooner only costs data.
      // Pull to refresh always fetches.
      staleTime: 5 * MINUTE,
      // Must be at least CACHE_AGE, or queries are dropped before they can be saved.
      gcTime: CACHE_AGE,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const persister = createAsyncStoragePersister({
  storage: Platform.OS === 'web' ? undefined : AsyncStorage,
  key: 'gymtracker-query-cache',
});

export const persistOptions: PersistQueryClientProviderProps['persistOptions'] = {
  persister,
  maxAge: CACHE_AGE,
  buster: CACHE_VERSION,
  dehydrateOptions: {
    // Keep the last good data even when the newest refetch failed, for example while offline.
    shouldDehydrateQuery: (query) => query.state.data !== undefined,
    shouldDehydrateMutation: () => false,
  },
};

/** Removes every trace of the signed-in user's data from memory and from the phone. */
export async function clearQueryCache() {
  queryClient.clear();
  await persister.removeClient();
}

/** Retries queries whose last fetch failed, for use once the connection or session is back. */
export function retryFailedQueries() {
  return queryClient.refetchQueries({ type: 'active', predicate: (query) => query.state.error !== null });
}
