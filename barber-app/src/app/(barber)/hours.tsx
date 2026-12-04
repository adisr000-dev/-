import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Button, Muted, Screen } from '../../components/ui';
import { HoursEditor, hoursError, shortTime } from '../../components/HoursEditor';
import { useAuth } from '../../lib/auth';
import { notify } from '../../lib/dialog';
import { friendlyError, supabase, type WorkingHours } from '../../lib/supabase';

export default function Hours() {
  const { shop } = useAuth();
  const [rows, setRows] = useState<WorkingHours[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.from('working_hours').select('*').eq('shop_id', shop.id).order('weekday');
    setRows(((data as WorkingHours[]) ?? []).map((r) => ({ ...r, open_time: shortTime(r.open_time), close_time: shortTime(r.close_time) })));
  }, [shop]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const update = (weekday: number, patch: Partial<WorkingHours>) =>
    setRows((rs) => rs.map((r) => (r.weekday === weekday ? { ...r, ...patch } : r)));

  async function save() {
    const err = hoursError(rows);
    if (err) return notify('שעה לא תקינה', err);
    setSaving(true);
    const { error } = await supabase.from('working_hours').upsert(rows);
    setSaving(false);
    if (error) return notify('שגיאה', friendlyError(error));
    notify('נשמר ✓', 'שעות הפעילות עודכנו.');
  }

  return (
    <Screen>
      <Muted>שעות הפעילות של המספרה. אנשי צוות עם שעות אישיות (בלשונית "צוות") עובדים לפי השעות שלהם.</Muted>
      <HoursEditor rows={rows} onChange={update} />
      <Button title="שמירה" onPress={save} loading={saving} />
    </Screen>
  );
}
