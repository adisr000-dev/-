import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { chooseShop } from './currentShop';
import { IS_MULTI } from './shop';
import { supabase, type Profile, type Shop } from './supabase';

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  shop: Shop | null;
  /** Torim: מנהל ראשי (פותח ומנהל עסקים) */
  isPlatformAdmin: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  session: null, profile: null, shop: null, isPlatformAdmin: false, loading: true, refresh: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<AuthState, 'refresh'>>({
    session: null, profile: null, shop: null, isPlatformAdmin: false, loading: true,
  });
  const seq = useRef(0);

  // טוענים חשבון + פרופיל + מספרה ומעדכנים את שלושתם יחד,
  // כדי שהמסכים לא יראו מצב ביניים (למשל "מחובר" בלי פרופיל) ויקפצו הלוך ושוב
  const apply = useCallback(async (s: Session | null) => {
    const my = ++seq.current;
    if (!s) {
      setState({ session: null, profile: null, shop: null, isPlatformAdmin: false, loading: false });
      return;
    }
    const [p, sh, pa] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('shops').select('*').eq('owner_id', s.user.id).maybeSingle(),
      IS_MULTI && !s.user.email?.endsWith('@phone.invalid') ? supabase.rpc('is_platform_admin') : Promise.resolve({ data: false }),
    ]);
    if (my !== seq.current) return; // הגיע עדכון חדש יותר בינתיים
    const shop = (sh.data as Shop) ?? null;
    const profile = (p.data as Profile) ?? null;
    // Torim: בעל עסק רואה תמיד את העסק שלו (שם, צבעים)
    if (shop && profile?.role === 'barber') await chooseShop(shop);
    setState({
      session: s,
      profile,
      shop,
      isPlatformAdmin: pa.data === true,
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
