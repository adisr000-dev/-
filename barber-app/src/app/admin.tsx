import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { chooseShop } from '../lib/currentShop';
import { IS_MULTI, PLATFORM_NAME, SHOP, toEmail } from '../lib/shop';
import type { Shop } from '../lib/supabase';
import { friendlyError, supabase } from '../lib/supabase';
import { notify } from '../lib/dialog';

// כניסה נסתרת לבעל העסק. נפתחת בלחיצה ארוכה על שם המספרה במסך הבית.
// אין כאן הרשמה: את המשתמש של בעל העסק פותחים רק ב-Supabase (ראו SETUP.md)

export default function Admin() {
  const { refresh, loading, profile, shop, isPlatformAdmin } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  // כבר מחובר (למשל נכנס מסימנייה לדף הכניסה) — ישר לניהול, בלי להתחבר שוב
  if (!loading && !busy && profile?.role === 'barber' && shop) return <Redirect href="/(barber)" />;
  if (!loading && !busy && isPlatformAdmin) return <Redirect href="/platform" />;

  async function submit() {
    if (!username.trim() || !password) return notify('חסרים פרטים', 'נא למלא שם משתמש וסיסמה.');
    setBusy(true);
    try {
      // Torim: שם המשתמש מוביל לעסק של בעל העסק (או למנהל הראשי)
      let email = toEmail(username);
      if (IS_MULTI && !username.includes('@')) {
        const { data: e } = await supabase.rpc('owner_email', { p_username: username.trim() });
        email = (e as string | null) ?? `${username.trim().toLowerCase()}@torim.app`;
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (IS_MULTI) {
        const { data: admin } = await supabase.rpc('is_platform_admin');
        const { data: own } = await supabase.from('shops').select('*').eq('owner_id', data.user.id).maybeSingle();
        if (own) { await chooseShop(own as Shop); await refresh(); router.replace('/(barber)'); return; }
        if (admin === true) { await refresh(); router.replace('/platform'); return; }
        await supabase.auth.signOut();
        throw new Error('אין למשתמש הזה עסק לניהול.');
      }
      // מוודאים שזה באמת הבעלים של המספרה הזו
      const { data: shop } = await supabase.from('shops').select('slug').eq('owner_id', data.user.id).maybeSingle();
      if (!shop || shop.slug !== SHOP.slug) {
        await supabase.auth.signOut();
        throw new Error('אין הרשאת ניהול למספרה הזו.');
      }
      await refresh();
      router.replace('/(barber)');
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>{IS_MULTI ? `${PLATFORM_NAME} לבעלי עסקים` : `ניהול ${SHOP.name}`}</Title>
      <Muted>{IS_MULTI ? 'כניסה עם שם המשתמש והסיסמה שקיבלתם.' : 'כניסה לבעל העסק בלבד.'}</Muted>
      <Field label="שם משתמש" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
      <Field label="סיסמה" value={password} onChangeText={setPassword} secureTextEntry />
      <Button title="כניסה" onPress={submit} loading={busy} />
    </Screen>
  );
}
