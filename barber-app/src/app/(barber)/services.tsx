import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Chip, Field, Muted, Screen, Toggle } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { ask, notify } from '../../lib/dialog';
import { friendlyError, supabase, type Service, type ServiceStaff, type Staff } from '../../lib/supabase';
import { staffForService } from '../../lib/slots';
import { colors } from '../../lib/theme';

type Draft = { name: string; duration: string; price: string; category: string; staff: string[] };
const empty: Draft = { name: '', duration: '30', price: '', category: '', staff: [] };

export default function Services() {
  const { shop } = useAuth();
  const [list, setList] = useState<Service[]>([]);
  const [team, setTeam] = useState<Staff[]>([]);
  const [links, setLinks] = useState<ServiceStaff[]>([]);
  const [openId, setOpenId] = useState<string | null>(null); // שירות בעריכה, או 'new'
  const [draft, setDraft] = useState<Draft>(empty);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    const [sv, st, ln] = await Promise.all([
      supabase.from('services').select('*').eq('shop_id', shop.id).order('created_at'),
      supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort').order('created_at'),
      supabase.from('service_staff').select('*').eq('shop_id', shop.id),
    ]);
    setList((sv.data as Service[]) ?? []);
    setTeam((st.data as Staff[]) ?? []);
    setLinks((ln.data as ServiceStaff[]) ?? []);
  }, [shop]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const categories = [...new Set(['מספרה', 'קליניקה', ...list.map((s) => s.category?.trim()).filter(Boolean)])] as string[];
  const staffOf = (id: string) => links.filter((l) => l.service_id === id).map((l) => l.staff_id);
  const staffNames = (id: string) => staffForService(id, team.filter((t) => t.active), links).map((t) => t.name).join(', ') || '—';

  function open(s: Service | 'new') {
    if (s === 'new') {
      setDraft(empty);
      setOpenId('new');
    } else {
      setDraft({ name: s.name, duration: String(s.duration_min), price: String(s.price), category: s.category ?? '', staff: staffOf(s.id) });
      setOpenId(s.id);
    }
  }

  async function save() {
    const d = parseInt(draft.duration, 10);
    const p = parseFloat(draft.price || '0');
    if (!draft.name.trim() || !d || d < 5) return notify('בדקו את הפרטים', 'צריך שם ומשך של 5 דקות לפחות.');
    setSaving(true);
    try {
      const row = { name: draft.name.trim(), duration_min: d, price: p, category: draft.category.trim() || null };
      let id = openId!;
      if (openId === 'new') {
        const { data, error } = await supabase.from('services').insert({ ...row, shop_id: shop!.id }).select('id').single();
        if (error) throw error;
        id = data.id;
      } else {
        const { error } = await supabase.from('services').update(row).eq('id', id);
        if (error) throw error;
      }
      // מי מבצע: מוחקים ומכניסים מחדש (אף אחד מסומן = כל הצוות)
      const { error: e1 } = await supabase.from('service_staff').delete().eq('service_id', id);
      if (e1) throw e1;
      if (draft.staff.length) {
        const { error: e2 } = await supabase.from('service_staff')
          .insert(draft.staff.map((staff_id) => ({ shop_id: shop!.id, service_id: id, staff_id })));
        if (e2) throw e2;
      }
      setOpenId(null);
      load();
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggle(s: Service) {
    const { error } = await supabase.from('services').update({ active: !s.active }).eq('id', s.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  async function remove(s: Service) {
    if (!(await ask('מחיקת שירות', `למחוק את "${s.name}"?`, 'מחיקה'))) return;
    const { error } = await supabase.from('services').delete().eq('id', s.id);
    if (error) return notify('שגיאה', friendlyError(error));
    setOpenId(null);
    load();
  }

  const toggleStaff = (id: string) =>
    setDraft((d) => ({ ...d, staff: d.staff.includes(id) ? d.staff.filter((x) => x !== id) : [...d.staff, id] }));

  const editor = (s?: Service) => (
    <View style={{ gap: 12, marginTop: 4 }}>
      <Field label="שם" value={draft.name} onChangeText={(t) => setDraft({ ...draft, name: t })} placeholder="תספורת ילד" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="משך (דקות)" value={draft.duration} onChangeText={(t) => setDraft({ ...draft, duration: t })} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="מחיר (₪)" value={draft.price} onChangeText={(t) => setDraft({ ...draft, price: t })} keyboardType="decimal-pad" /></View>
      </View>
      <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>קטגוריה</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {categories.map((c) => (
          <Chip key={c} label={c} selected={draft.category === c} onPress={() => setDraft({ ...draft, category: draft.category === c ? '' : c })} />
        ))}
      </View>
      <Field label="או קטגוריה חדשה" value={categories.includes(draft.category) ? '' : draft.category} onChangeText={(t) => setDraft({ ...draft, category: t })} placeholder="למשל: טיפולי פנים" />
      {team.length > 1 && (
        <>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>מי מבצע את השירות?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {team.map((t) => <Chip key={t.id} label={t.name} selected={draft.staff.includes(t.id)} onPress={() => toggleStaff(t.id)} />)}
          </View>
          <Muted style={{ fontSize: 13 }}>{draft.staff.length ? 'רק מי שמסומן יופיע ללקוח בשירות הזה' : 'אף אחד לא מסומן = כל מי שלא שויך לשירותים מסוימים (למשל לא נופר, אם היא משויכת ללייזר)'}</Muted>
        </>
      )}
      <Button title={s ? 'שמירה' : 'הוספת השירות'} onPress={save} loading={saving} />
      {s && <Button title="מחיקת השירות" variant="outline" onPress={() => remove(s)} />}
      <Text onPress={() => setOpenId(null)} style={{ textAlign: 'center', color: colors.muted, fontWeight: '600', padding: 6 }}>סגירה</Text>
    </View>
  );

  return (
    <Screen>
      <Muted>לחיצה על שירות פותחת עריכה: מחיר, משך, קטגוריה ומי מבצע אותו.</Muted>
      {list.map((s) => (
        <Card key={s.id}>
          <Pressable onPress={() => (openId === s.id ? setOpenId(null) : open(s))} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: s.active ? colors.text : colors.muted }}>{s.name} ✎</Text>
              <Muted>{s.duration_min} דק׳ · ₪{s.price}{s.category ? ` · ${s.category}` : ''}</Muted>
              {team.length > 1 ? <Muted style={{ fontSize: 13 }}>{staffNames(s.id)}</Muted> : null}
            </View>
            <Toggle value={s.active} onValueChange={() => toggle(s)} />
          </Pressable>
          {openId === s.id && editor(s)}
        </Card>
      ))}

      <Card>
        {openId === 'new' ? (
          <>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>שירות חדש</Text>
            {editor()}
          </>
        ) : (
          <Button title="+ שירות חדש" onPress={() => open('new')} />
        )}
      </Card>
    </Screen>
  );
}
