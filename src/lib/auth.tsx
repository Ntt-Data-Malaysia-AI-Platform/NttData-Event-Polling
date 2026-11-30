import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

interface AuthState {
  session: Session | null;
  isAdmin: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [ready, setReady] = useState(false);
  // User id whose admin status has been resolved. Keeping this separate from the
  // session object means token refreshes / focus events (which hand us a new
  // session object for the same user) never flip the app back to a loading state.
  const [checkedFor, setCheckedFor] = useState<string | null>(null);
  const userId = session?.user.id ?? null;
  const loading = !ready || (userId !== null && checkedFor !== userId);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function check() {
      if (!ready) return;
      if (!userId) {
        setIsAdmin(false);
        setCheckedFor(null);
        return;
      }
      const { data } = await supabase.rpc('is_admin');
      if (!cancelled) {
        setIsAdmin(data === true);
        setCheckedFor(userId);
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, [userId, ready]);

  const value: AuthState = {
    session,
    isAdmin,
    loading,
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return error ? error.message : null;
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
