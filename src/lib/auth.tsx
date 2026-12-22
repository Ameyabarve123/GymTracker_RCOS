import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import { clearQueryCache, retryFailedQueries } from '@/lib/queryClient';
import { readStoredSession, supabase } from '@/lib/supabase';

type AuthContextValue = {
  session: Session | null;
  userId: string | null;
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, username: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let mounted = true;
    // Set once supabase reports a definite answer, which always beats the copy read from storage.
    let settled = false;

    // Every token refresh creates a new session object. Skip the re-render when nothing changed.
    function apply(next: Session | null) {
      const nextToken = next?.access_token;
      setSession((previous) => {
        const sameToken = previous?.access_token === nextToken;
        return sameToken ? previous : next;
      });
      setInitializing(false);
    }

    // Start from the session saved on the phone, so the first screen never waits for the network.
    readStoredSession()
      .catch(() => null)
      .then((stored) => {
        if (mounted && !settled) apply(stored);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (nextSession) {
        settled = true;
        apply(nextSession);
        if (event === 'TOKEN_REFRESHED') void retryFailedQueries();
      } else if (event === 'SIGNED_OUT') {
        settled = true;
        apply(null);
        void clearQueryCache();
      }
      // An INITIAL_SESSION event without a session can simply mean the phone is offline. The saved
      // session above already decides that case; a rejected session arrives as SIGNED_OUT.
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      userId: session?.user.id ?? null,
      initializing,
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      },
      signUp: async (email, password, username) => {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: username.trim() } },
        });
        if (error) throw error;
        // If email confirmation is on, there is no session yet.
        return { needsConfirmation: !data.session };
      },
      signOut: async () => {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      },
    }),
    [session, initializing]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
