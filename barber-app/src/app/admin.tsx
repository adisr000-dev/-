import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '../components/T';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { TRIAL_DAYS } from '../lib/plans';
import { SAAS_LIVE } from '../lib/saas';
import { colors } from '../lib/theme';
import { useAuth } from '../lib/auth';
import { ownerSignIn } from '../lib/ownerAuth';
import { IS_MULTI, PLATFORM_NAME, SHOP } from '../lib/shop';
import { friendlyError } from '../lib/supabase';
import { notify } from '../lib/dialog';

// כניסה נסתרת לבעל העסק. נפתחת בלחיצה ארוכה על שם המספרה במסך הבית.
// אין כאן הרשמה: את המשתמש של בעל העסק פותחים רק ב-Supabase (ראו SETUP.md)

export default function Admin() {
  const { refresh, loading, profile, shop, isPlatformAdmin } = useAuth();
  const { u } = useLocalSearchParams<{ u?: string }>();
  const [username, setUsername] = useState(typeof u === 'string' ? u : '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  // כבר מחובר (למשל נכנס מסימנייה לדף הכניסה) — ישר לניהול, בלי להתחבר שוב
  if (!loading && !busy && profile?.role === 'barber' && shop) return <Redirect href="/(barber)" />;
  if (!loading && !busy && isPlatformAdmin) return <Redirect href="/platform" />;

  async function submit() {
    if (!username.trim() || !password) return notify('חסרים פרטים', 'נא למלא שם משתמש וסיסמה.');
    setBusy(true);
    try {
      const to = await ownerSignIn(username, password);
      await refresh();
      router.replace(to);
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
      <Field label="שם משתמש · Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" />
      <Field label="סיסמה · Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="password" textContentType="password" />
      <Button title="כניסה · Sign in" onPress={submit} loading={busy} />
      {IS_MULTI && SAAS_LIVE ? (
        <Pressable onPress={() => router.push('/signup')} style={styles.signup}>
          <Text style={styles.signupTitle}>אין לך עדיין חשבון?</Text>
          <Text style={styles.signupLink}>{`פתיחת עסק חדש — ${TRIAL_DAYS} יום ראשונים בחינם`}</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  signup: { marginTop: 18, paddingVertical: 16, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'center', gap: 4 },
  signupTitle: { fontSize: 15, color: colors.muted },
  signupLink: { fontSize: 16, fontWeight: '800', color: colors.primary, textDecorationLine: 'underline' },
});
