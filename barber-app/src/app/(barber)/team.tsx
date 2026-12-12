import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../../components/T';
import { Button, Card, Field, Muted, Screen, Toggle } from '../../components/ui';
import { HoursEditor, hoursError, shortTime, type HoursRow } from '../../components/HoursEditor';
import { useAuth } from '../../lib/auth';
import { pickAndUpload } from '../../lib/media';
import { friendlyError, supabase, type Staff, type StaffHours, type WorkingHours } from '../../lib/supabase';
import { colors } from '../../lib/theme';
import { notify } from '../../lib/dialog';

export default function Team() {
  const { shop } = useAuth();
  const [list, setList] = useState<Staff[]>([]);
  const [name, setName] = useState('');
  const [uploading, setUploading] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [ownHours, setOwnHours] = useState<StaffHours[]>([]);
  const [shopHours, setShopHours] = useState<WorkingHours[]>([]);
  // עריכת שעות אישיות: id של איש הצוות + הטבלה בעריכה
  const [hoursFor, setHoursFor] = useState<{ id: string; own: boolean; rows: HoursRow[] } | null>(null);
  const [savingHours, setSavingHours] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    const [st, sh, wh] = await Promise.all([
      supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort').order('created_at'),
      supabase.from('staff_hours').select('*').eq('shop_id', shop.id),
      supabase.from('working_hours').select('*').eq('shop_id', shop.id).order('weekday'),
    ]);
    setList((st.data as Staff[]) ?? []);
    setOwnHours((sh.data as StaffHours[]) ?? []);
    setShopHours((wh.data as WorkingHours[]) ?? []);
  }, [shop]);

  const hasOwn = (id: string) => ownHours.some((h) => h.staff_id === id);

  function openHours(m: Staff) {
    if (hoursFor?.id === m.id) return setHoursFor(null);
    const own = hasOwn(m.id);
    // מתחילים מהשעות האישיות, או מהעתק של שעות המספרה
    const rows = [0, 1, 2, 3, 4, 5, 6].map((w) => {
      const h = own ? ownHours.find((x) => x.staff_id === m.id && x.weekday === w) : shopHours.find((x) => x.weekday === w);
      return { weekday: w, is_open: own ? !!h?.is_open : !!h?.is_open, open_time: shortTime(h?.open_time ?? '09:00'), close_time: shortTime(h?.close_time ?? '19:00') };
    });
    setHoursFor({ id: m.id, own, rows });
  }

  async function saveHours() {
    if (!hoursFor) return;
    setSavingHours(true);
    try {
      if (!hoursFor.own) {
        const { error } = await supabase.from('staff_hours').delete().eq('staff_id', hoursFor.id);
        if (error) throw error;
      } else {
        const err = hoursError(hoursFor.rows);
        if (err) { notify('שעה לא תקינה', err); return; }
        const { error } = await supabase.from('staff_hours')
          .upsert(hoursFor.rows.map((r) => ({ ...r, shop_id: shop!.id, staff_id: hoursFor.id })));
        if (error) throw error;
      }
      setHoursFor(null);
      await load();
      notify('נשמר ✓');
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setSavingHours(false);
    }
  }

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    if (!name.trim()) return;
    const { error } = await supabase.from('staff').insert({ shop_id: shop!.id, name: name.trim(), sort: list.length });
    if (error) return notify('שגיאה', friendlyError(error));
    setName('');
    load();
  }

  async function update(m: Staff, patch: Partial<Staff>) {
    const { error } = await supabase.from('staff').update(patch).eq('id', m.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  async function photo(m: Staff) {
    try {
      setUploading(m.id);
      const url = await pickAndUpload(shop!.id, 'staff', [4, 5]);
      if (url) await update(m, { photo_url: url });
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setUploading(null);
    }
  }

  async function saveName(m: Staff) {
    const v = editing?.name.trim();
    setEditing(null);
    if (v && v !== m.name) await update(m, { name: v });
  }

  return (
    <Screen>
      <Muted>אנשי הצוות שמופיעים ללקוחות. לכל אחד אפשר להגדיר שעות עבודה משלו, ובלשונית "שירותים" לבחור מי מבצע כל שירות.</Muted>
      {list.map((m) => (
        <Card key={m.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => photo(m)} style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
            {m.photo_url ? <Image source={{ uri: m.photo_url }} style={{ width: 64, height: 64 }} contentFit="cover" />
              : <Text style={{ fontSize: 12, color: colors.muted }}>{uploading === m.id ? '...' : '+ תמונה'}</Text>}
          </Pressable>
          <View style={{ flex: 1 }}>
            {editing?.id === m.id ? (
              <TextInput
                autoFocus value={editing.name} onChangeText={(t) => setEditing({ id: m.id, name: t })}
                onBlur={() => saveName(m)} onSubmitEditing={() => saveName(m)}
                style={{ fontSize: 17, fontWeight: '700', color: colors.text, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 2 }}
              />
            ) : (
              <Text onPress={() => setEditing({ id: m.id, name: m.name })} style={{ fontSize: 17, fontWeight: '700', color: m.active ? colors.text : colors.muted }}>{m.name} ✎</Text>
            )}
            <Muted>{m.active ? 'מקבל תורים' : 'לא מקבל תורים'}</Muted>
          </View>
          <Toggle value={m.active} onValueChange={(v) => update(m, { active: v })} />
          </View>
          <Pressable onPress={() => openHours(m)} style={{ paddingVertical: 4 }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>
              {`🕒 ${hasOwn(m.id) ? 'שעות עבודה אישיות' : 'לפי שעות המספרה'} · ${hoursFor?.id === m.id ? 'סגירה' : 'עריכה'}`}
            </Text>
          </Pressable>
          {hoursFor?.id === m.id && (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Toggle value={hoursFor.own} onValueChange={(v) => setHoursFor({ ...hoursFor, own: v })} />
                <Text style={{ flex: 1, fontWeight: '700', color: colors.text }}>שעות עבודה משלו/ה</Text>
              </View>
              {hoursFor.own ? (
                <HoursEditor
                  flat
                  rows={hoursFor.rows}
                  onChange={(w, patch) => setHoursFor({ ...hoursFor, rows: hoursFor.rows.map((r) => (r.weekday === w ? { ...r, ...patch } : r)) })}
                />
              ) : (
                <Muted>עובד/ת לפי שעות הפעילות של המספרה (לשונית "שעות").</Muted>
              )}
              <Button title="שמירת השעות" onPress={saveHours} loading={savingHours} />
            </View>
          )}
        </Card>
      ))}
      <Card>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>איש צוות חדש</Text>
        <Field label="שם" value={name} onChangeText={setName} placeholder="מאור" />
        <Button title="הוספה" onPress={add} />
      </Card>
    </Screen>
  );
}
