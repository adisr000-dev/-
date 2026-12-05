import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { customerSignIn, customerSignUp, isPhoneOk } from '../lib/customerAuth';
import { notify } from '../lib/dialog';
import { SHOP } from '../lib/shop';
import { friendlyError, supabase } from '../lib/supabase';
import { colors } from '../lib/theme';

// כניסת לקוחות: הרשמה עם שם מלא + טלפון + סיסמה, כניסה עם טלפון + סיסמה
export default function Login() {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<'signup' | 'login' | 'email'>('signup');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (mode === 'signup' && fullName.trim().length < 2) return notify('בדקו את הפרטים', 'נא למלא שם מלא.');
    if (mode !== 'email' && !isPhoneOk(phone)) return notify('בדקו את הפרטים', 'נא למלא מספר טלפון תקין.');
    if (mode === 'email' && !email.includes('@')) return notify('בדקו את הפרטים', 'נא למלא אימייל.');
    if (password.length < 6) return notify('בדקו את הפרטים', 'הסיסמה צריכה להיות באורך 6 תווים לפחות.');
    setBusy(true);
    try {
      if (mode === 'signup') await customerSignUp(fullName, phone, password);
      else if (mode === 'login') await customerSignIn(phone, password);
      else {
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

  const link = (label: string, to: typeof mode) => (
    <Pressable onPress={() => setMode(to)}>
      <Text style={{ color: colors.text, textAlign: 'center', fontWeight: '600', padding: 8 }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <Title>{mode === 'signup' ? `הצטרפות ל${SHOP.name}` : 'כניסה'}</Title>
      <Muted>
        {mode === 'signup'
          ? 'נרשמים פעם אחת, ומאז נכנסים מכל טלפון עם המספר והסיסמה.'
          : mode === 'login' ? 'נכנסים עם מספר הטלפון והסיסמה שבחרתם.' : 'למי שנרשם בעבר עם אימייל.'}
      </Muted>
      {mode === 'signup' && <Field label="שם מלא" value={fullName} onChangeText={setFullName} autoComplete="name" />}
      {mode === 'email' ? (
        <Field label="אימייל" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      ) : (
        <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      )}
      <Field
        label={mode === 'signup' ? 'בחרו סיסמה (6 תווים לפחות)' : 'סיסמה'}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'signup' ? 'new-password' : 'password'}
      />
      <Button title={mode === 'signup' ? 'הרשמה' : 'כניסה'} onPress={submit} loading={busy} />
      {mode === 'signup' ? link('כבר נרשמתי? לכניסה', 'login') : link('עוד לא נרשמתי? להרשמה', 'signup')}
      {mode === 'login' && (
        <>
          <Muted style={{ textAlign: 'center', fontSize: 13 }}>שכחתם סיסמה? פנו למספרה ונאפס לכם.</Muted>
          {link('נרשמתי בעבר עם אימייל', 'email')}
        </>
      )}
    </Screen>
  );
}
