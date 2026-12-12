import { Redirect, router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/T';
import Feather from '@expo/vector-icons/Feather';
import { Button, Card, Field, Muted } from '../components/ui';
import { useAuth } from '../lib/auth';
import { BUSINESS_KINDS, isNewUsername, kindHours, searchKinds, THEMES, type TemplateService } from '../lib/businessKinds';
import { chooseShop } from '../lib/currentShop';
import { notify } from '../lib/dialog';
import { TRIAL_DAYS } from '../lib/plans';
import { SAAS_LIVE } from '../lib/saas';
import { PLATFORM_NAME } from '../lib/shop';
import { friendlyError, supabase, type Shop } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { START, tr } from '../lib/i18n';

// פתיחת עסק עצמאית: סוג עסק → פרטים ואימות נייד → שירותים → צבעים → שם משתמש וסיסמה → מוכן.
// העסק מקבל חודש ניסיון. אין כאן מחירים ואין תשלום — את המסלול בוחרים אחר כך במסך "המנוי שלי".

const STEPS = ['סוג העסק', 'פרטי העסק', 'על העסק', 'שירותים', 'עיצוב', 'כניסה', 'מוכן'];
const WEB_URL = process.env.EXPO_PUBLIC_BOOKING_URL;
type Svc = TemplateService & { on: boolean };

// "@dana.nails" / "instagram.com/dana.nails/" → "dana.nails"
const igUser = (t: string) => {
  const u = t.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[a-z0-9._]{1,30}$/i.test(u) ? u.toLowerCase() : '';
};

const phoneOk = (p: string) => /^05\d{8}$/.test(p.replace(/\D/g, '').replace(/^972/, '0'));

export default function Signup() {
  const { refresh } = useAuth();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  // שלב 1
  const [q, setQ] = useState('');
  const [kindId, setKindId] = useState('');
  // שלב 2
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  // על העסק
  const [address, setAddress] = useState('');
  const [about, setAbout] = useState('');
  const [instagram, setInstagram] = useState('');
  // שלב 3
  const [services, setServices] = useState<Svc[]>([]);
  // שלב 4
  const [themeId, setThemeId] = useState('classic');
  // שלב 5
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [created, setCreated] = useState<Shop | null>(null);

  const kind = BUSINESS_KINDS.find((k) => k.id === kindId);
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const kinds = useMemo(() => searchKinds(q), [q]);
  if (!SAAS_LIVE && !created) return <Redirect href="/join" />;

  function pickKind(id: string) {
    setKindId(id);
    const k = BUSINESS_KINDS.find((x) => x.id === id);
    setServices((k?.services ?? []).map((s) => ({ ...s, name: tr(s.name), on: true })));
    setStep(1);
  }

  async function sendCode() {
    if (!phoneOk(phone)) return notify('מספר לא תקין', 'נא לכתוב מספר נייד, למשל 0501234567.');
    setBusy(true);
    const { error } = await supabase.rpc('signup_send_code', { p_phone: phone });
    setBusy(false);
    if (error) return notify('הקוד לא נשלח', friendlyError(error));
    setCodeSent(true);
    notify('נשלח קוד ב-SMS', 'הקוד בתוקף לשעה.');
  }

  async function checkDetails() {
    if (name.trim().length < 2) return notify('חסר שם', 'נא לכתוב את שם העסק.');
    if (!codeSent || code.trim().length !== 6) return notify('חסר קוד', 'שלחו קוד לנייד וכתבו אותו כאן.');
    setBusy(true);
    const { data, error } = await supabase.rpc('signup_check', { p_phone: phone, p_code: code.trim(), p_name: name.trim(), p_username: '' });
    setBusy(false);
    // קוד שגוי חוזר כתשובה ולא כשגיאה (כך השרת סופר ניסיונות שגויים)
    if (error || data === 'WRONG_CODE') return notify('שגיאה', friendlyError(error ?? { message: 'WRONG_CODE' }));
    setStep(2);
  }

  function aboutNext() {
    if (address.trim().length < 3) return notify('חסרה כתובת', 'נא לכתוב את כתובת העסק (רחוב ועיר). הלקוחות יקבלו כפתור ניווט אליה.');
    if (instagram.trim() && !igUser(instagram)) return notify('אינסטגרם', 'נא לכתוב את שם המשתמש באינסטגרם, למשל dana.nails');
    setStep(3);
  }

  function servicesNext() {
    const on = services.filter((s) => s.on && s.name.trim());
    if (!on.length) return notify('אין שירותים', 'צריך לפחות שירות אחד. אפשר לשנות הכל אחר כך.');
    if (on.some((s) => !(s.duration >= 5 && s.duration <= 480))) return notify('משך לא תקין', 'משך שירות: בין 5 ל-480 דקות.');
    setStep(4);
  }

  async function create() {
    const u = username.trim().toLowerCase();
    if (!isNewUsername(u)) return notify('שם משתמש', friendlyError({ message: 'BAD_NEW_USERNAME' }));
    if (password.length < 6) return notify('סיסמה', 'הסיסמה צריכה להיות באורך 6 תווים לפחות.');
    if (!agree) return notify('תנאי שימוש', 'כדי להמשיך צריך לאשר את תנאי השימוש ומדיניות הפרטיות.');
    setBusy(true);
    try {
      const chk = await supabase.rpc('signup_check', { p_phone: phone, p_code: code.trim(), p_name: name.trim(), p_username: u });
      if (chk.error) throw chk.error;
      if (chk.data === 'WRONG_CODE') throw new Error('WRONG_CODE');
      const email = `${u}@torim.app`;
      const { data: sess } = await supabase.auth.getSession();
      if (sess.session?.user.email !== email) {
        const su = await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim() } } });
        if (su.error) {
          // ניסיון קודם שנקטע באמצע: המשתמש כבר קיים — נכנסים איתו וממשיכים
          if (!/already registered/i.test(su.error.message)) throw su.error;
          const si = await supabase.auth.signInWithPassword({ email, password });
          if (si.error) throw new Error('USERNAME_TAKEN');
        } else if (!su.data.session) {
          throw new Error('EMAIL_CONFIRM_ON');
        }
      }
      const { data: id, error } = await supabase.rpc('self_create_shop', {
        p_phone: phone, p_code: code.trim(), p_name: name.trim(), p_kind: kind?.id ?? '',
        p_primary: theme.primary, p_accent: theme.accent, p_background: theme.bg,
        p_services: services.filter((s) => s.on && s.name.trim()).map((s) => ({ name: s.name.trim(), duration: s.duration, price: s.price })),
        p_hours: kindHours(kind),
        p_address: address.trim(), p_about: about.trim(), p_instagram: igUser(instagram),
      });
      if (error) throw error;
      if (!id) throw new Error('WRONG_CODE');
      const { data: shop } = await supabase.from('shops').select('*').eq('id', id as string).single();
      if (shop) { await chooseShop(shop as Shop); setCreated(shop as Shop); }
      await refresh();
      setStep(6);
    } catch (e) {
      notify('העסק לא נפתח', friendlyError(e));
      // הקוד פג או שגוי: חוזרים לשלב הראשון כדי לשלוח קוד חדש (כל מה שמילאו נשמר)
      if ((e as { message?: string })?.message?.includes('WRONG_CODE')) { setCode(''); setCodeSent(false); setStep(1); }
    } finally {
      setBusy(false);
    }
  }

  const link = created ? (WEB_URL ? `${WEB_URL.replace(/\/$/, '')}/book/${created.slug}` : `/book/${created.slug}`) : '';
  const setSvc = (i: number, patch: Partial<Svc>) => setServices((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const num = (t: string) => Number(t.replace(/[^\d.]/g, '')) || 0;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: tr('פתיחת עסק'), headerBackVisible: step === 0 || step === 6 ? undefined : false,
        headerLeft: step > 0 && step < 6 ? () => (
          <Pressable onPress={() => setStep(step - 1)} hitSlop={12}><Feather name="chevron-right" size={26} color={colors.text} /></Pressable>
        ) : undefined }} />
      <View style={styles.progress}>
        {STEPS.map((s, i) => <View key={s} style={[styles.bar, i <= step && { backgroundColor: colors.primary }]} />)}
      </View>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {step === 0 && (
          <>
            <Text style={styles.h1}>איזה עסק יש לך?</Text>
            <Muted>{`נכין לך שירותים ושעות פתיחה מתאימים — ${TRIAL_DAYS} יום ראשונים בחינם, בלי כרטיס אשראי.`}</Muted>
            <View style={styles.search}>
              <Feather name="search" size={18} color={colors.muted} />
              <TextInput value={q} onChangeText={setQ} placeholder="חיפוש" placeholderTextColor={colors.muted} style={styles.searchInput} />
            </View>
            <Card style={{ paddingVertical: 4, paddingHorizontal: 0 }}>
              {kinds.map((k, i) => (
                <Pressable key={k.id} onPress={() => pickKind(k.id)} style={[styles.kindRow, i > 0 && styles.rowLine, kindId === k.id && styles.kindOn]}>
                  <View style={[styles.kindIcon, { backgroundColor: k.color }]}><Text style={{ fontSize: 20 }}>{k.emoji}</Text></View>
                  <Text style={styles.kindLabel}>{k.label}</Text>
                  {kindId === k.id ? <Feather name="check-circle" size={20} color={colors.primary} /> : <Feather name="chevron-left" size={20} color={colors.muted} />}
                </Pressable>
              ))}
              {!kinds.length ? <Muted style={{ padding: 16 }}>לא נמצא. בחרו "אחר".</Muted> : null}
            </Card>
          </>
        )}

        {step === 1 && (
          <>
            <Text style={styles.h1}>פרטי העסק</Text>
            <Card style={{ gap: 12 }}>
              <Field label="שם העסק (כך הלקוחות יחפשו אותו)" value={name} onChangeText={setName} placeholder="למשל: דנה ציפורניים" />
              <Field label="הנייד שלך" value={phone} onChangeText={(t) => { setPhone(t); setCodeSent(false); setCode(''); }} keyboardType="phone-pad" placeholder="0501234567" />
              {codeSent ? (
                <>
                  <Field label="הקוד שקיבלת ב-SMS" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456"
                    textContentType="oneTimeCode" autoComplete="sms-otp" />
                  <Pressable onPress={sendCode} disabled={busy}><Text style={styles.link}>לא הגיע? שליחה מחדש</Text></Pressable>
                </>
              ) : (
                <Button title="שליחת קוד אימות" variant="outline" onPress={sendCode} loading={busy} />
              )}
              <Muted>{'תזכורות ה-SMS ללקוחות יישלחו מהמספר הזה, כך שתשובות יגיעו ישר אליך.'}</Muted>
            </Card>
            <Button title="המשך" onPress={checkDetails} loading={busy && codeSent} disabled={!codeSent} />
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.h1}>על העסק</Text>
            <Muted>הפרטים האלה יופיעו בדף העסק שהלקוחות רואים.</Muted>
            <Card style={{ gap: 12 }}>
              <Field label="כתובת העסק *" value={address} onChangeText={setAddress} placeholder="רחוב, מספר, עיר" />
              <Muted>הלקוחות יקבלו כפתור ניווט ב-Waze ישר לעסק.</Muted>
              <Field label="כמה מילים על העסק" value={about} onChangeText={setAbout} multiline maxLength={500}
                placeholder={`למשל: ${kind?.label ?? 'העסק'} עם ניסיון של 10 שנים. מקפידים על יחס אישי, היגיינה ותוצאה מושלמת.`}
                style={{ minHeight: 90, textAlignVertical: 'top' }} />
              <Field label="אינסטגרם (לא חובה)" value={instagram} onChangeText={setInstagram} autoCapitalize="none" autoCorrect={false} placeholder="dana.nails" />
              <Muted>בדף העסק יופיע כפתור שמעביר את הלקוחות לאינסטגרם שלך.</Muted>
            </Card>
            <Button title="המשך" onPress={aboutNext} />
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.h1}>השירותים שלך</Text>
            <Muted>הכנו רשימה לפי סוג העסק. סמנו מה מתאים ועדכנו מחירים — אפשר לשנות הכל גם אחר כך.</Muted>
            {services.map((s, i) => (
              <Card key={i} style={[{ gap: 8 }, !s.on && { opacity: 0.5 }]}>
                <View style={styles.svcHead}>
                  <Pressable onPress={() => setSvc(i, { on: !s.on })} hitSlop={8}>
                    <Feather name={s.on ? 'check-square' : 'square'} size={22} color={s.on ? colors.primary : colors.muted} />
                  </Pressable>
                  <TextInput value={s.name} onChangeText={(t) => setSvc(i, { name: t })} style={styles.svcName} maxLength={60} />
                </View>
                <View style={styles.svcNums}>
                  <View style={{ flex: 1 }}><Field label="דקות" value={String(s.duration)} onChangeText={(t) => setSvc(i, { duration: num(t) })} keyboardType="number-pad" /></View>
                  <View style={{ flex: 1 }}><Field label="מחיר ₪" value={String(s.price)} onChangeText={(t) => setSvc(i, { price: num(t) })} keyboardType="decimal-pad" /></View>
                </View>
              </Card>
            ))}
            <Pressable style={styles.addBtn} onPress={() => setServices((l) => [...l, { name: '', duration: 30, price: 0, on: true }])}>
              <Feather name="plus" size={18} color={colors.text} /><Text style={styles.addText}>הוספת שירות</Text>
            </Pressable>
            <Muted>שעות הפתיחה הוגדרו לפי סוג העסק. אפשר לשנות אותן במסך "שעות".</Muted>
            <Button title="המשך" onPress={servicesNext} />
          </>
        )}

        {step === 4 && (
          <>
            <Text style={styles.h1}>העיצוב של העסק</Text>
            <Muted>כך הלקוחות יראו את העסק באפליקציה. אפשר להחליף אחר כך.</Muted>
            <View style={styles.themes}>
              {THEMES.map((t) => (
                <Pressable key={t.id} onPress={() => setThemeId(t.id)} style={styles.themeItem}>
                  <View style={[styles.swatch, { backgroundColor: t.bg, borderColor: themeId === t.id ? t.primary : colors.border }]}>
                    <View style={[styles.swatchTop, { backgroundColor: t.primary }]} />
                    <View style={[styles.swatchDot, { backgroundColor: t.accent }]} />
                    {themeId === t.id ? <View style={styles.swatchCheck}><Feather name="check" size={14} color="#fff" /></View> : null}
                  </View>
                  <Text style={styles.themeLabel}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.preview, { backgroundColor: theme.bg }]}>
              <Text style={[styles.previewName, { color: '#1A1A1A' }]}>{name.trim() || 'שם העסק'}</Text>
              <Text style={{ color: '#6B6B6B', textAlign: 'center' }}>{kind?.emoji} {kind?.label}</Text>
              <View style={[styles.previewBtn, { backgroundColor: theme.primary }]}><Text style={styles.previewBtnText}>קביעת תור</Text></View>
              <View style={[styles.previewChip, { borderColor: theme.accent }]}><Text style={{ color: '#1A1A1A' }}>{services.find((s) => s.on)?.name || 'שירות'}</Text></View>
            </View>
            <Button title="המשך" onPress={() => setStep(5)} />
          </>
        )}

        {step === 5 && (
          <>
            <Text style={styles.h1}>הכניסה שלך לניהול</Text>
            <Card style={{ gap: 12 }}>
              <Field label="שם משתמש (באנגלית)" value={username} onChangeText={(t) => setUsername(t.toLowerCase())} autoCapitalize="none" autoCorrect={false} placeholder="dana-nails" />
              <Muted>{'שם המשתמש הוא גם הכתובת של העסק, למשל: torim.expo.app/book/dana-nails'}</Muted>
              <Field label="סיסמה (לפחות 6 תווים)" value={password} onChangeText={setPassword} secureTextEntry />
              <Pressable style={styles.agree} onPress={() => setAgree(!agree)}>
                <Feather name={agree ? 'check-square' : 'square'} size={22} color={agree ? colors.primary : colors.muted} />
                <Text style={styles.agreeText}>
                  {'קראתי ואני מסכים/ה ל'}
                  <Text style={styles.link} onPress={() => router.push('/terms')}>תנאי השימוש</Text>
                  {' ול'}
                  <Text style={styles.link} onPress={() => router.push('/privacy')}>מדיניות הפרטיות</Text>
                </Text>
              </Pressable>
            </Card>
            <Button title={`פתיחת העסק — ${TRIAL_DAYS} יום חינם`} onPress={create} loading={busy} />
          </>
        )}

        {step === 6 && created && (
          <>
            <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
              <Text style={{ fontSize: 48 }}>🎉</Text>
              <Text style={styles.h1}>{`${created.name} מוכן!`}</Text>
              <Muted style={{ textAlign: 'center' }}>{`תקופת הניסיון התחילה — ${TRIAL_DAYS} יום בחינם. עכשיו שתפו את הקישור עם הלקוחות כדי שיקבעו תורים.`}</Muted>
              <Text selectable style={styles.linkBox}>{link}</Text>
              <View style={{ alignSelf: 'stretch', gap: 10 }}>
                <Button title="שיתוף הקישור" variant="outline" onPress={() => Share.share({ message: tr(`לקביעת תור ב${created.name}: ${link}`) })} />
                {WEB_URL ? null : <Button title="פתיחת הקישור" variant="outline" onPress={() => Linking.openURL(link)} />}
                <Button title="כניסה לניהול העסק" onPress={() => router.replace('/(barber)')} />
              </View>
              <Muted style={{ textAlign: 'center' }}>{'תקבל עכשיו SMS מ-019 עם קישור. לחיצה אחת עליו — ותזכורות ה-SMS ללקוחות ייצאו מהמספר שלך.'}</Muted>
              <Muted style={{ textAlign: 'center' }}>{`כניסה בפעם הבאה: שם משתמש ${created.slug} והסיסמה שבחרת.`}</Muted>
            </Card>
          </>
        )}
      </ScrollView>
      <Text style={styles.footer}>{PLATFORM_NAME}</Text>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6, paddingHorizontal: 20, paddingTop: 8 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  page: { padding: 20, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center', paddingBottom: 60 },
  h1: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: START },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 16, color: colors.text, textAlign: START },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  kindOn: { backgroundColor: colors.bg },
  kindIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  kindLabel: { flex: 1, fontSize: 16, color: colors.text, textAlign: START },
  link: { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline', textAlign: START },
  svcHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  svcName: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text, textAlign: START, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border },
  svcNums: { flexDirection: 'row', gap: 10 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border, borderRadius: 12, paddingVertical: 12 },
  addText: { fontSize: 15, fontWeight: '700', color: colors.text },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' },
  themeItem: { alignItems: 'center', gap: 6, width: 84 },
  swatch: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  swatchTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 28 },
  swatchDot: { position: 'absolute', bottom: 10, width: 16, height: 16, borderRadius: 8 },
  swatchCheck: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  themeLabel: { fontSize: 13, color: colors.text },
  preview: { borderRadius: 16, padding: 20, gap: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  previewName: { fontSize: 20, fontWeight: '900' },
  previewBtn: { alignSelf: 'stretch', borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  previewBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  previewChip: { borderWidth: 2, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#fff' },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  agreeText: { flex: 1, fontSize: 14, color: colors.text, textAlign: START, lineHeight: 22 },
  linkBox: { fontSize: 15, fontWeight: '700', color: colors.text, backgroundColor: colors.bg, borderRadius: 10, padding: 10, textAlign: 'center' },
  footer: { textAlign: 'center', color: colors.muted, fontSize: 12, paddingBottom: 10 },
}));
