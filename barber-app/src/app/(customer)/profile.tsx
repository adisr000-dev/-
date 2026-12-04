import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Button, Card, Field, Muted, Screen, Title } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { friendlyError, supabase } from '../../lib/supabase';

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
      return Alert.alert('בדקו את הפרטים', 'נא למלא שם ומספר טלפון תקין.');
    }
    setSaving(true);
    const { error } = await supabase.from('profiles')
      .update({ full_name: fullName.trim(), phone: phone.trim() }).eq('id', session!.user.id);
    setSaving(false);
    if (error) return Alert.alert('שגיאה', friendlyError(error));
    await refresh();
    Alert.alert('נשמר ✓');
  }

  if (!session) {
    return (
      <Screen>
        <Card>
          <Title>ברוכים הבאים</Title>
          <Muted>הירשמו פעם אחת, ומאז קובעים תור בכמה לחיצות.</Muted>
          <Button title="כניסה / הרשמה" onPress={() => router.push('/login')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>הפרטים שלי</Title>
      <Muted>{session?.user.email}</Muted>
      <Field label="שם מלא" value={fullName} onChangeText={setFullName} />
      <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Button title="שמירה" onPress={save} loading={saving} />
      <Button title="התנתקות" variant="outline" onPress={() => supabase.auth.signOut().then(refresh).then(() => router.replace('/(customer)'))} />
    </Screen>
  );
}
