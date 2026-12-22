import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? 'public-anon-key-placeholder';

/**
 * Whether Supabase has been configured via environment variables.
 * The app renders a friendly setup screen when this is false instead of crashing.
 */
export const isSupabaseConfigured = Boolean(
  process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
);

// The same key supabase-js picks by default, so people who are signed in stay signed in.
const sessionStorageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

/**
 * When a session cannot be refreshed, supabase-js silently sends table requests with the public
 * key instead. Row Level Security then answers with an empty list, which would replace real data
 * on screen. Every table here needs a signed-in user, so fail those requests instead.
 */
const signedInFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.includes('/rest/v1/')) {
    const authorization = new Headers(init?.headers).get('Authorization');
    if (authorization === `Bearer ${supabaseAnonKey}`) {
      throw new Error('Could not reach the server to refresh your sign-in. Check your connection and try again.');
    }
  }
  return fetch(input, init);
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // AsyncStorage is unavailable during SSR/web prerender; guard with Platform.
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    storageKey: sessionStorageKey,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: { fetch: signedInFetch },
});

/**
 * Reads the saved session straight from the phone. Unlike `supabase.auth.getSession()`, this never
 * waits for the network, even when the access token has expired. Requests are still safe, because
 * supabase-js refreshes the token before it sends each one.
 */
export async function readStoredSession(): Promise<Session | null> {
  if (Platform.OS === 'web') {
    const { data } = await supabase.auth.getSession();
    return data.session;
  }
  try {
    const text = await AsyncStorage.getItem(sessionStorageKey);
    if (!text) return null;
    const session = JSON.parse(text) as Session | null;
    if (!session?.access_token || !session.refresh_token || !session.user?.id) return null;
    return session;
  } catch {
    return null;
  }
}
