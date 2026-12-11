import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Button, Muted, Screen } from '../../components/ui';
import { BreaksEditor } from '../../components/BreaksEditor';
import { HoursEditor, hoursError, shortTime } from '../../components/HoursEditor';
import { breaksError, type ShopBreak } from '../../lib/breaks';
import { useAuth } from '../../lib/auth';
import { notify } from '../../lib/dialog';
import { friendlyError, supabase, type WorkingHours } from '../../lib/supabase';

export default function Hours() {
  const { shop, refresh } = useAuth();
  const [rows, setRows] = useState<WorkingHours[]>([]);
  const [breaksOn, setBreaksOn] = useState(false);
  const [breaks, setBreaks] = useState<ShopBreak[]>([]);
  const [breaksReady, setBreaksReady] = useState(false); // עדכון 023 הורץ
  const [team, setTeam] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.from('working_hours').select('*').eq('shop_id', shop.id).order('weekday');
    setRows(((data as WorkingHours[]) ?? []).map((r) => ({ ...r, open_time: shortTime(r.open_time), close_time: shortTime(r.close_time) })));
    const [br, st] = await Promise.all([
      supabase.from('shop_breaks').select('*').eq('shop_id', shop.id).order('start_time'),
      supabase.from('staff').select('id, name').eq('shop_id', shop.id).eq('active', true).order('sort').order('created_at'),
    ]);
    setTeam((st.data as { id: string; name: string }[]) ?? []);
    setBreaksReady(!br.error);
    setBreaks(((br.data as ShopBreak[]) ?? []).map((b) => ({ ...b, start_time: shortTime(b.start_time), end_time: shortTime(b.end_time) })));
    setBreaksOn(!!shop.breaks_enabled);
  }, [shop]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const update = (weekday: number, patch: Partial<WorkingHours>) =>
    setRows((rs) => rs.map((r) => (r.weekday === weekday ? { ...r, ...patch } : r)));

  async function save() {
    const err = hoursError(rows) ?? (breaksOn ? breaksError(breaks) : null);
    if (err) return notify('שעה לא תקינה', err);
    setSaving(true);
    const { error } = await supabase.from('working_hours').upsert(rows);
    const br = !error && breaksReady && shop
      ? await supabase.rpc('save_breaks', {
        p_shop_id: shop.id, p_enabled: breaksOn,
        p_breaks: (breaksOn ? breaks : breaks.filter((b) => !breaksError([b])))
          .map((b) => ({ start: b.start_time, end: b.end_time, days: b.days, staff: b.staff_ids ?? [] })),
      })
      : { error: null };
    setSaving(false);
    if (error || br.error) return notify('שגיאה', friendlyError(error ?? br.error));
    if (breaksReady) await refresh();
    notify('נשמר ✓', breaksOn ? 'שעות הפעילות וההפסקות עודכנו.' : 'שעות הפעילות עודכנו.');
  }

  return (
    <Screen>
      <Muted>שעות הפעילות של המספרה. אנשי צוות עם שעות אישיות (בלשונית "צוות") עובדים לפי השעות שלהם.</Muted>
      <HoursEditor rows={rows} onChange={update} />
      {breaksReady ? <BreaksEditor enabled={breaksOn} breaks={breaks} team={team} onEnabled={setBreaksOn} onChange={setBreaks} /> : null}
      <Button title="שמירה" onPress={save} loading={saving} />
    </Screen>
  );
}
