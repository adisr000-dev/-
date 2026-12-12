import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/T';
import { Button, Card, Chip, Field, Muted } from '../components/ui';
import { notify } from '../lib/dialog';
import { TRIAL_DAYS } from '../lib/plans';
import { SAAS_LIVE } from '../lib/saas';
import { PLATFORM_NAME } from '../lib/shop';
import { friendlyError, supabase } from '../lib/supabase';
import { colors } from '../lib/theme';
import { START } from '../lib/i18n';

// "רוצה אפליקציה כזו לעסק שלך?" — בעל עסק משאיר פרטים, והמנהל מקבל הודעה. כתובת: /join
const KINDS = ['מספרה', 'עיצוב שיער', 'ציפורניים', 'קוסמטיקה', 'לייזר', 'קליניקה', 'אחר'];

export default function Join() {
  const { shop } = useLocalSearchParams<{ shop?: string }>();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [business, setBusiness] = useState('');
  const [kind, setKind] = useState('');
  const [city, setCity] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    if (name.trim().length < 2) return notify('חסר שם', 'נא לכתוב שם מלא.');
    setSending(true);
    const { error } = await supabase.rpc('submit_business_lead', {
      p_name: name, p_phone: phone, p_business: business, p_kind: kind, p_city: city, p_note: note,
      p_shop: typeof shop === 'string' && /^[0-9a-f-]{36}$/i.test(shop) ? shop : null,
    });
    setSending(false);
    if (error) {
      const m = error.message;
      return notify('לא נשלח', m.includes('BAD_PHONE') ? 'נא לכתוב מספר נייד, למשל 0501234567.'
        : m.includes('TOO_MANY') ? 'יש כרגע עומס. נסו שוב מחר.' : friendlyError(error));
    }
    setSent(true);
  }

  if (sent) {
    return (
      <View style={styles.page}>
        <Card style={{ gap: 10, alignItems: 'center', paddingVertical: 30 }}>
          <Text style={{ fontSize: 44 }}>✓</Text>
          <Text style={styles.h1}>תודה! הפרטים נשלחו</Text>
          <Muted>נחזור אליך בהקדם כדי לספר על האפליקציה ולהתאים אותה לעסק שלך.</Muted>
        </Card>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={styles.h1}>{`אפליקציה לניהול תורים לעסק שלך`}</Text>
        <Muted>{`${PLATFORM_NAME} — יומן תורים, תזכורות אוטומטיות ללקוחות, רשימת לקוחות וקביעת תור בקליק, עם השם והלוגו של העסק שלך. השאירו פרטים ונחזור אליכם.`}</Muted>
        {SAAS_LIVE ? (<>
        <Card style={{ gap: 10, alignItems: 'stretch' }}>
          <Text style={styles.label}>{`רוצים להתחיל עכשיו? פותחים את העסק לבד בכמה דקות — ${TRIAL_DAYS} יום ראשונים בחינם.`}</Text>
          <Button title="פתיחת עסק עכשיו" onPress={() => router.push('/signup')} />
        </Card>
        <Muted>או השאירו פרטים ונחזור אליכם:</Muted>
        </>) : null}
        <Card style={{ gap: 12 }}>
          <Field label="שם מלא *" value={name} onChangeText={setName} placeholder="ישראל ישראלי" />
          <Field label="טלפון נייד *" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="0501234567" />
          <Field label="שם העסק" value={business} onChangeText={setBusiness} />
          <Text style={styles.label}>סוג העסק</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {KINDS.map((k) => <Chip key={k} label={k} selected={kind === k} onPress={() => setKind(kind === k ? '' : k)} />)}
          </View>
          <Field label="עיר" value={city} onChangeText={setCity} />
          <Field label="משהו שחשוב לך שנדע (לא חובה)" value={note} onChangeText={setNote} multiline style={{ minHeight: 70, textAlignVertical: 'top' }} />
          <Button title="שליחה" onPress={send} loading={sending} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  h1: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: START },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, textAlign: START },
});
