import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '../components/T';
import { Button, Card, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { customerEnter, customerSignIn, deviceSignIn, isPhoneOk } from '../lib/customerAuth';
import { notify } from '../lib/dialog';
import { looksLikeUsername, ownerSignIn } from '../lib/ownerAuth';
import { SHOP } from '../lib/shop';
import { friendlyError, supabase } from '../lib/supabase';
import { colors } from '../lib/theme';

// כניסת לקוחות: שם מלא + טלפון, בלי סיסמה. (מי שנרשם בעבר עם סיסמה / אימייל — עדיין יכול)
export default function Login() {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<'enter' | 'password' | 'email'>('enter');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false); // מחכים שהמספרה תאשר את המכשיר

  async function finish() {
    await refresh();
    if (router.canGoBack()) router.back();
    else router.replace('/(customer)');
  }

  // בזמן ההמתנה לאישור — בודקים כל 5 שניות אם אפשר כבר להיכנס
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(async () => { if (await deviceSignIn(phone)) { clearInterval(t); setPending(false); finish(); } }, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  // בעל עסק שהגיע בטעות לכניסת הלקוחות (למשל הקליד demo) — מכניסים אותו לניהול
  const ownerName = mode === 'email' ? email : mode === 'password' ? phone : '';
  const asOwner = mode !== 'enter' && !ownerName.includes('@') && looksLikeUsername(ownerName);

  async function submit() {
    // בעל עסק שהקליד שם משתמש (למשל demo) בשדה הטלפון בכניסה הרגילה — שולחים אותו למסך כניסת בעלי העסקים
    if (mode === 'enter' && looksLikeUsername(phone)) {
      router.push({ pathname: '/admin', params: { u: phone.trim() } });
      return;
    }
    // ...או בשדה השם, בלי טלפון תקין
    if (mode === 'enter' && looksLikeUsername(fullName) && !isPhoneOk(phone)) {
      router.push({ pathname: '/admin', params: { u: fullName.trim() } });
      return;
    }
    if (asOwner) {
      if (!password) return notify('בדקו את הפרטים', 'נא למלא סיסמה.');
      setBusy(true);
      try {
        const to = await ownerSignIn(ownerName, password);
        await refresh();
        router.replace(to);
      } catch (e) {
        notify('שגיאה', friendlyError(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === 'enter' && fullName.trim().length < 2) return notify('בדקו את הפרטים', 'נא למלא שם מלא.');
    if (mode !== 'email' && !isPhoneOk(phone)) return notify('בדקו את הפרטים', 'נא למלא מספר טלפון תקין.');
    if (mode === 'email' && !email.includes('@')) return notify('בדקו את הפרטים', 'נא למלא אימייל.');
    if (mode !== 'enter' && password.length < 6) return notify('בדקו את הפרטים', 'נא למלא סיסמה.');
    setBusy(true);
    try {
      if (mode === 'enter') {
        if ((await customerEnter(SHOP.slug, fullName, phone)) === 'pending') { setPending(true); return; }
      } else if (mode === 'password') await customerSignIn(phone, password);
      else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
      await finish();
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const link = (label: string, to: typeof mode) => (
    <Pressable onPress={() => { setPending(false); setMode(to); }}>
      <Text style={{ color: colors.text, textAlign: 'center', fontWeight: '600', padding: 8 }}>{label}</Text>
    </Pressable>
  );

  if (pending) {
    return (
      <Screen>
        <Title>כמעט סיימנו ⏳</Title>
        <Card style={{ gap: 10 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>המספר {phone} כבר רשום מטלפון אחר</Text>
          <Muted>שלחנו ל{SHOP.name} בקשה לאשר את הטלפון הזה. ברגע שיאשרו — תיכנסו אוטומטית, לא צריך לעשות כלום.</Muted>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator color={colors.primary} />
            <Muted>מחכים לאישור…</Muted>
          </View>
        </Card>
        <Button title="בדיקה עכשיו" variant="outline" onPress={async () => { if (await deviceSignIn(phone)) { setPending(false); finish(); } else notify('עוד לא אושר', 'אפשר להתקשר לעסק כדי שיאשרו מהר.'); }} />
        {link('יש לי סיסמה מההרשמה הקודמת', 'password')}
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{mode === 'enter' ? `כניסה ל${SHOP.name}` : 'כניסה'}</Title>
      <Muted>
        {mode === 'enter'
          ? 'רק שם וטלפון — בלי סיסמה. בפעם הבאה תהיו מחוברים אוטומטית.'
          : mode === 'password' ? 'למי שנרשם בעבר עם סיסמה.' : 'למי שנרשם בעבר עם אימייל.'}
      </Muted>
      {mode === 'enter' && <Field label="שם מלא" value={fullName} onChangeText={setFullName} autoComplete="name" />}
      {mode === 'email' ? (
        <Field label="אימייל או שם משתמש" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      ) : (
        <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" autoCapitalize="none" autoCorrect={false} />
      )}
      {mode !== 'enter' && (
        <Field label="סיסמה" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" autoCapitalize="none" autoCorrect={false} />
      )}
      <Button title="כניסה" onPress={submit} loading={busy} />
      {mode === 'enter' ? link('נרשמתי בעבר עם סיסמה', 'password') : link('חזרה לכניסה עם שם וטלפון', 'enter')}
      {mode === 'password' && link('נרשמתי בעבר עם אימייל', 'email')}
      <Pressable onPress={() => router.push('/admin')} accessibilityRole="button" accessibilityLabel="Business owner login"
        style={{ marginTop: 10, borderWidth: 2, borderColor: colors.primary, borderRadius: 14, paddingVertical: 12, alignItems: 'center', gap: 2 }}>
        <Text style={{ color: colors.primary, fontSize: 17, fontWeight: '800' }}>💼  בעלי עסקים? כניסה לניהול העסק</Text>
        <Text style={{ color: colors.primary, fontSize: 15, fontWeight: '700' }}>Business owner login</Text>
      </Pressable>
    </Screen>
  );
}
