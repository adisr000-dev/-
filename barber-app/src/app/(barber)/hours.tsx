import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { dayName } from '../../lib/slots';
import { friendlyError, supabase, type WorkingHours } from '../../lib/supabase';
import { colors, radius } from '../../lib/theme';
import { notify } from '../../lib/dialog';

const short = (t: string) => t.slice(0, 5);
const valid = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export default function Hours() {
  const { shop } = useAuth();
  const [rows, setRows] = useState<WorkingHours[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.from('working_hours').select('*').eq('shop_id', shop.id).order('weekday');
    setRows(((data as WorkingHours[]) ?? []).map((r) => ({ ...r, open_time: short(r.open_time), close_time: short(r.close_time) })));
  }, [shop]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const update = (weekday: number, patch: Partial<WorkingHours>) =>
    setRows((rs) => rs.map((r) => (r.weekday === weekday ? { ...r, ...patch } : r)));

  async function save() {
    for (const r of rows) {
      if (!r.is_open) continue;
      if (!valid(r.open_time) || !valid(r.close_time) || r.close_time <= r.open_time) {
        return notify('שעה לא תקינה', `בדקו את יום ${dayName(r.weekday)} (פורמט 09:00).`);
      }
    }
    setSaving(true);
    const { error } = await supabase.from('working_hours').upsert(rows);
    setSaving(false);
    if (error) return notify('שגיאה', friendlyError(error));
    notify('נשמר ✓', 'שעות הפעילות עודכנו.');
  }

  return (
    <Screen>
      <Muted>לקוחות יוכלו לקבוע תורים רק בשעות האלה.</Muted>
      {rows.map((r) => (
        <Card key={r.weekday} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ width: 56, fontSize: 16, fontWeight: '700', color: colors.text }}>{dayName(r.weekday)}</Text>
          <Switch value={r.is_open} onValueChange={(v) => update(r.weekday, { is_open: v })} />
          {r.is_open ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
              <TimeBox value={r.open_time} onChange={(t) => update(r.weekday, { open_time: t })} />
              <Text style={{ color: colors.muted }}>עד</Text>
              <TimeBox value={r.close_time} onChange={(t) => update(r.weekday, { close_time: t })} />
            </View>
          ) : (
            <Muted style={{ flex: 1 }}>סגור</Muted>
          )}
        </Card>
      ))}
      <Button title="שמירה" onPress={save} loading={saving} />
    </Screen>
  );
}

function TimeBox({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      maxLength={5}
      keyboardType="numbers-and-punctuation"
      style={{
        width: 68, height: 42, borderWidth: 1, borderColor: colors.border, borderRadius: radius,
        textAlign: 'center', fontSize: 16, color: colors.text, backgroundColor: colors.bg,
      }}
    />
  );
}
