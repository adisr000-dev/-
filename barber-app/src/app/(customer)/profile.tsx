import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Card, Field, Muted, Screen, Title } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { isPhoneAccount, phoneFromEmail } from '../../lib/customerAuth';
import { friendlyError, supabase } from '../../lib/supabase';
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

  if (!session) {
    return (
      <Screen>
        <Card>
          <Title>ברוכים הבאים</Title>
          <Muted>נרשמים פעם אחת עם שם, טלפון וסיסמה — ומאז נכנסים מכל טלפון.</Muted>
          <Button title="כניסה" onPress={() => router.push('/login')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>הפרטים שלי</Title>
      {session?.user.email ? (
        <Muted>{isPhoneAccount(session.user.email) ? `נכנסים עם הטלפון ${phoneFromEmail(session.user.email)} והסיסמה שלך` : session.user.email}</Muted>
      ) : null}
      <Field label="שם מלא" value={fullName} onChangeText={setFullName} />
      <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Button title="שמירה" onPress={save} loading={saving} />
      <Button title="התנתקות" variant="outline" onPress={logout} />
    </Screen>
  );
}
