import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text } from 'react-native';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { friendlyError, supabase } from '../lib/supabase';
import { colors } from '../lib/theme';

export default function Login() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email.includes('@') || password.length < 6) {
      Alert.alert('בדקו את הפרטים', 'צריך אימייל תקין וסיסמה של 6 תווים לפחות.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) {
          Alert.alert('כמעט שם', 'שלחנו לך מייל לאישור. אשרו אותו ואז התחברו.');
          setMode('login');
          return;
        }
      }
      router.replace('/');
    } catch (e) {
      Alert.alert('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>{mode === 'login' ? 'ברוכים השבים ✂️' : 'פתיחת חשבון ספר'}</Title>
      <Muted>ניהול תורים פשוט למספרה שלך. הלקוחות קובעים לבד, אתה מספר.</Muted>
      <Field label="אימייל" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="סיסמה" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      <Button title={mode === 'login' ? 'כניסה' : 'הרשמה'} onPress={submit} loading={busy} />
      <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')}>
        <Text style={{ color: colors.text, textAlign: 'center', fontWeight: '600', padding: 8 }}>
          {mode === 'login' ? 'אין לך חשבון? להרשמה' : 'כבר רשום? לכניסה'}
        </Text>
      </Pressable>
    </Screen>
  );
}
