import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Card, Field, Muted, Screen, Title } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { clearShop } from '../../lib/currentShop';
import { isPhoneAccount, phoneFromEmail } from '../../lib/customerAuth';
import { IS_MULTI, SHOP } from '../../lib/shop';
import { friendlyError, supabase } from '../../lib/supabase';
import { LanguageButton } from '../../components/LanguagePicker';
import { ask, notify } from '../../lib/dialog';

export default function Profile() {
  const { session, profile, refresh } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile]);

  async function save() {
    if (fullName.trim().length < 2 || !/^[0-9+\- ]{9,15}$/.test(phone.trim())) {
      return notify('בדקו את הפרטים', 'נא למלא שם ומספר טלפון תקין.');
    }
    setSaving(true);
    const { error } = await supabase.from('profiles')
      .update({ full_name: fullName.trim(), phone: phone.trim() }).eq('id', session!.user.id);
    setSaving(false);
    if (error) return notify('שגיאה', friendlyError(error));
    await refresh();
    notify('נשמר ✓');
  }

  async function logout() {
    // בלי אימייל אי אפשר לחזור לאותו חשבון, לכן מזהירים לפני
    if (!session?.user.email && !(await ask('התנתקות', 'אחרי ההתנתקות התורים שלך לא יופיעו כאן במכשיר (הם נשארים שמורים במספרה). להתנתק?', 'כן, להתנתק'))) return;
    await supabase.auth.signOut();
    await refresh();
    router.replace('/(customer)');
  }

  // מחיקת חשבון — חובה של אפל וגוגל
  async function deleteAccount() {
    if (!(await ask('מחיקת חשבון', 'החשבון והפרטים שלך יימחקו לצמיתות, והתורים העתידיים שלך יבוטלו. אי אפשר לבטל את זה. למחוק?', 'כן, למחוק'))) return;
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return notify('שגיאה', friendlyError(error));
    await supabase.auth.signOut();
    await refresh();
    notify('החשבון נמחק');
    router.replace('/(customer)');
  }

  // Torim: מעבר לעסק אחר (החשבון של הלקוח נשאר)
  const switchShop = IS_MULTI ? (
    <Card>
      <Muted>{`העסק הנוכחי: ${SHOP.name}`}</Muted>
      <Button title="החלפת עסק" variant="outline" onPress={async () => {
        if (!(await ask('החלפת עסק', 'לעבור לעסק אחר? אפשר לחזור לכאן בכל רגע עם השם של העסק.', 'כן, להחליף'))) return;
        await clearShop();
        router.replace('/pick');
      }} />
    </Card>
  ) : null;

  if (!session) {
    return (
      <Screen>
        <Card>
          <LanguageButton style={{ alignSelf: 'flex-end' }} />
          <Title>ברוכים הבאים</Title>
          <Muted>נכנסים עם שם וטלפון בלבד — בלי סיסמה.</Muted>
          <Button title="כניסה" onPress={() => router.push('/login')} />
        </Card>
        {switchShop}
        <Button title="מדיניות פרטיות" variant="outline" onPress={() => router.push('/privacy')} />
      <Button title="תנאי שימוש" variant="outline" onPress={() => router.push('/terms')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <LanguageButton style={{ alignSelf: 'flex-end' }} />
      <Title>הפרטים שלי</Title>
      {session?.user.email ? (
        <Muted>{isPhoneAccount(session.user.email) ? `מחובר/ת עם הטלפון ${phoneFromEmail(session.user.email)}` : session.user.email}</Muted>
      ) : null}
      <Field label="שם מלא" value={fullName} onChangeText={setFullName} />
      <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Button title="שמירה" onPress={save} loading={saving} />
      <Button title="התנתקות" variant="outline" onPress={logout} />
      {switchShop}
      <Button title="מחיקת החשבון" variant="danger" onPress={deleteAccount} />
      <Button title="מדיניות פרטיות" variant="outline" onPress={() => router.push('/privacy')} />
      <Button title="תנאי שימוש" variant="outline" onPress={() => router.push('/terms')} />
    </Screen>
  );
}
