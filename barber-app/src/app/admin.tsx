import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { SHOP, toEmail } from '../lib/shop';
import { friendlyError, supabase } from '../lib/supabase';

// כניסה נסתרת לבעל העסק. נפתחת בלחיצה ארוכה על שם המספרה במסך הבית.
// אין כאן הרשמה: את המשתמש של בעל העסק פותחים רק ב-Supabase (ראו SETUP.md)

export default function Admin() {
  const { refresh } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!username.trim() || !password) return Alert.alert('חסרים פרטים', 'נא למלא שם משתמש וסיסמה.');
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: toEmail(username), password });
      if (error) throw error;
      // מוודאים שזה באמת הבעלים של המספרה הזו
      const { data: shop } = await supabase.from('shops').select('slug').eq('owner_id', data.user.id).maybeSingle();
      if (!shop || shop.slug !== SHOP.slug) {
        await supabase.auth.signOut();
        throw new Error('אין הרשאת ניהול למספרה הזו.');
      }
      await refresh();
      router.replace('/(barber)');
    } catch (e) {
      Alert.alert('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>ניהול {SHOP.name}</Title>
      <Muted>כניסה לבעל העסק בלבד.</Muted>
      <Field label="שם משתמש" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
      <Field label="סיסמה" value={password} onChangeText={setPassword} secureTextEntry />
      <Button title="כניסה" onPress={submit} loading={busy} />
    </Screen>
  );
}
