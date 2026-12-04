import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase, type Shop } from './supabase';

type AuthState = {
  session: Session | null;
  shop: Shop | null;
  loading: boolean;
  refreshShop: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null, shop: null, loading: true, refreshShop: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);

  const loadShop = useCallback(async (s: Session | null) => {
    if (!s) { setShop(null); return; }
    const { data } = await supabase.from('shops').select('*').eq('owner_id', s.user.id).maybeSingle();
    setShop((data as Shop) ?? null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadShop(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      loadShop(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadShop]);

  const refreshShop = useCallback(() => loadShop(session), [loadShop, session]);

  return (
    <AuthContext.Provider value={{ session, shop, loading, refreshShop }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
