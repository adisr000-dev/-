import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Field, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { friendlyError, supabase } from '../lib/supabase';

const toSlug = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

export default function Onboarding() {
  const { session, refreshShop } = useAuth();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    const cleanSlug = toSlug(slug);
    if (name.trim().length < 2) return Alert.alert('חסר שם', 'איך קוראים למספרה?');
    if (cleanSlug.length < 3) return Alert.alert('כתובת קצרה מדי', 'בחרו כתובת באנגלית, לפחות 3 תווים (למשל dani-barber).');
    setBusy(true);
    try {
      const { error } = await supabase.from('shops').insert({
        owner_id: session!.user.id, name: name.trim(), slug: cleanSlug,
        phone: phone.trim() || null, address: address.trim() || null,
      });
      if (error) throw error;
      await refreshShop();
      router.replace('/(barber)');
    } catch (e) {
      Alert.alert('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>בואו נקים את המספרה</Title>
      <Muted>אפשר לשנות הכל אחר כך. נוסיף לך שירותים ושעות פעילות לדוגמה.</Muted>
      <Field label="שם המספרה" value={name} onChangeText={setName} placeholder="המספרה של דני" />
      <Field
        label="כתובת לדף ההזמנה (באנגלית)"
        value={slug}
        onChangeText={(t) => setSlug(t.toLowerCase())}
        autoCapitalize="none"
        placeholder="dani-barber"
      />
      <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label="כתובת המספרה" value={address} onChangeText={setAddress} placeholder="רחוב הרצל 1, תל אביב" />
      <Button title="יצירת המספרה" onPress={create} loading={busy} />
    </Screen>
  );
}
