import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import type { Persister, PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { Platform } from 'react-native';

import { createSplitPersister } from '@/lib/split-persister';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** How long saved data may be shown at launch while fresh data loads. */
const CACHE_AGE = 7 * DAY;

/**
 * There is one of these for every day or month that was opened, so the old ones have to go.
 * Only today's food is ever shown; past workouts can be opened from the calendar.
 */
const DATED_QUERIES: Record<string, number> = {
  'daily-log': CACHE_AGE,
  'workout-day': 90 * DAY,
  'workout-dates': 90 * DAY,
};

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

// The web version saves nothing on the device.
const persister: Persister = Platform.OS === 'web'
  ? { persistClient() {}, restoreClient: async () => undefined, removeClient() {} }
  : createSplitPersister({ storage: AsyncStorage, key: 'gymtracker-query-cache', maxAge: (queryKey) => DATED_QUERIES[String(queryKey[0])] ?? Infinity });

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
