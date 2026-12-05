import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { notify } from '../lib/dialog';
import { SHOP } from '../lib/shop';
import { friendlyError, supabase } from '../lib/supabase';
import { colors } from '../lib/theme';

// כניסת לקוחות: רק שם מלא וטלפון. החשבון נשמר במכשיר, בלי אימייל וסיסמה
export default function Login() {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<'quick' | 'email'>('quick');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (mode === 'quick' && (fullName.trim().length < 2 || !/^[0-9+\- ]{9,15}$/.test(phone.trim()))) {
      return notify('בדקו את הפרטים', 'נא למלא שם מלא ומספר טלפון תקין.');
    }
    if (mode === 'email' && (!email.includes('@') || !password)) {
      return notify('בדקו את הפרטים', 'נא למלא אימייל וסיסמה.');
    }
    setBusy(true);
    try {
      if (mode === 'quick') {
        const { error } = await supabase.auth.signInAnonymously({
          options: { data: { full_name: fullName.trim(), phone: phone.trim() } },
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
      await refresh();
      if (router.canGoBack()) router.back();
      else router.replace('/(customer)');
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>{mode === 'quick' ? `ברוכים הבאים ל${SHOP.name}` : 'כניסה עם אימייל'}</Title>
      {mode === 'quick' ? (
        <>
          <Muted>רק שם וטלפון — ואפשר לקבוע תור.</Muted>
          <Field label="שם מלא" value={fullName} onChangeText={setFullName} autoComplete="name" />
          <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
        </>
      ) : (
        <>
          <Muted>למי שנרשם בעבר עם אימייל וסיסמה.</Muted>
          <Field label="אימייל" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <Field label="סיסמה" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
        </>
      )}
      <Button title={mode === 'quick' ? 'המשך' : 'כניסה'} onPress={submit} loading={busy} />
      <Pressable onPress={() => setMode(mode === 'quick' ? 'email' : 'quick')}>
        <Text style={{ color: colors.muted, textAlign: 'center', fontWeight: '600', padding: 8 }}>
          {mode === 'quick' ? 'נרשמתי בעבר עם אימייל' : 'חזרה — כניסה עם שם וטלפון'}
        </Text>
      </Pressable>
    </Screen>
  );
}
