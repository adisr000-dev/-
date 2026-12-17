import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '../components/T';
import { Button, Card, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { customerEnter, deviceSignIn, isPhoneOk } from '../lib/customerAuth';
import { notify } from '../lib/dialog';
import { looksLikeUsername } from '../lib/ownerAuth';
import { SHOP } from '../lib/shop';
import { friendlyError } from '../lib/supabase';
import { colors } from '../lib/theme';

// כניסת לקוחות: רק שם מלא + טלפון, בלי סיסמה. בעלי עסקים נכנסים במסך נפרד (/admin)
export default function Login() {
  const { refresh } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false); // מחכים שהעסק יאשר את המכשיר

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

  async function submit() {
    // בעל עסק שהקליד שם משתמש (למשל demo) בשדה הטלפון או בשדה השם — שולחים אותו למסך כניסת בעלי העסקים
    if (looksLikeUsername(phone)) {
      router.push({ pathname: '/admin', params: { u: phone.trim() } });
      return;
    }
    if (looksLikeUsername(fullName) && !isPhoneOk(phone)) {
      router.push({ pathname: '/admin', params: { u: fullName.trim() } });
      return;
    }
    if (fullName.trim().length < 2) return notify('בדקו את הפרטים', 'נא למלא שם מלא.');
    if (!isPhoneOk(phone)) return notify('בדקו את הפרטים', 'נא למלא מספר טלפון תקין.');
    setBusy(true);
    try {
      if ((await customerEnter(SHOP.slug, fullName, phone)) === 'pending') { setPending(true); return; }
      await finish();
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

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
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{`כניסה ל״${SHOP.name}״ כלקוח`}</Title>
      <Muted>רק שם וטלפון — בלי סיסמה. בפעם הבאה תהיו מחוברים אוטומטית.</Muted>
      <Field label="שם מלא" value={fullName} onChangeText={setFullName} autoComplete="name" />
      <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" autoCapitalize="none" autoCorrect={false} />
      <Button title="כניסה" onPress={submit} loading={busy} />
      <Pressable onPress={() => router.push('/admin')} accessibilityRole="button" accessibilityLabel="Business owner login" style={ownerBtn}>
        <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>💼  כניסה לבעלי עסקים</Text>
        <Text style={{ color: GOLD, fontSize: 15, fontWeight: '700' }}>Business owner login</Text>
      </Pressable>
    </Screen>
  );
}

// אותו סגנון כמו הכפתור במסך הפתיחה
const GOLD = '#C9A24B';
const ownerBtn = { marginTop: 18, backgroundColor: '#111', borderWidth: 2, borderColor: GOLD, borderRadius: 16, paddingVertical: 14, alignItems: 'center' as const, gap: 2 };
