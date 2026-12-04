import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase, type Profile, type Shop } from './supabase';

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  shop: Shop | null;
  loading: boolean;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null, profile: null, shop: null, loading: true, refresh: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<AuthState, 'refresh'>>({
    session: null, profile: null, shop: null, loading: true,
  });
  const seq = useRef(0);

  // טוענים חשבון + פרופיל + מספרה ומעדכנים את שלושתם יחד,
  // כדי שהמסכים לא יראו מצב ביניים (למשל "מחובר" בלי פרופיל) ויקפצו הלוך ושוב
  const apply = useCallback(async (s: Session | null) => {
    const my = ++seq.current;
    if (!s) {
      setState({ session: null, profile: null, shop: null, loading: false });
      return;
    }
    const [p, sh] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('shops').select('*').eq('owner_id', s.user.id).maybeSingle(),
    ]);
    if (my !== seq.current) return; // הגיע עדכון חדש יותר בינתיים
    setState({
      session: s,
      profile: (p.data as Profile) ?? null,
      shop: (sh.data as Shop) ?? null,
      loading: false,
    });
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      // לפי ההמלצה של Supabase: לא קוראים לשרת מתוך המאזין עצמו
      setTimeout(() => apply(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [apply]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await apply(data.session);
  }, [apply]);

  return <AuthContext.Provider value={{ ...state, refresh }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
