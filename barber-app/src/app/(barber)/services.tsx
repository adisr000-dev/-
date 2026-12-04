import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { Button, Card, Field, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { friendlyError, supabase, type Service } from '../../lib/supabase';
import { colors } from '../../lib/theme';
import { notify } from '../../lib/dialog';

export default function Services() {
  const { shop } = useAuth();
  const [list, setList] = useState<Service[]>([]);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('30');
  const [price, setPrice] = useState('');

  const load = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.from('services').select('*').eq('shop_id', shop.id).order('created_at');
    setList((data as Service[]) ?? []);
  }, [shop]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    const d = parseInt(duration, 10);
    const p = parseFloat(price || '0');
    if (!name.trim() || !d || d < 5) return notify('בדקו את הפרטים', 'צריך שם ומשך של 5 דקות לפחות.');
    const { error } = await supabase.from('services').insert({ shop_id: shop!.id, name: name.trim(), duration_min: d, price: p });
    if (error) return notify('שגיאה', friendlyError(error));
    setName(''); setPrice(''); setDuration('30');
    load();
  }

  async function toggle(s: Service) {
    const { error } = await supabase.from('services').update({ active: !s.active }).eq('id', s.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  async function remove(s: Service) {
    const { error } = await supabase.from('services').delete().eq('id', s.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  return (
    <Screen>
      {list.map((s) => (
        <Card key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: s.active ? colors.text : colors.muted }}>{s.name}</Text>
            <Muted>{s.duration_min} דק׳ · ₪{s.price}</Muted>
          </View>
          <Switch value={s.active} onValueChange={() => toggle(s)} />
          <Text onPress={() => remove(s)} style={{ color: colors.danger, fontWeight: '600', padding: 6 }}>מחיקה</Text>
        </Card>
      ))}

      <Card>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>שירות חדש</Text>
        <Field label="שם" value={name} onChangeText={setName} placeholder="תספורת ילד" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="משך (דקות)" value={duration} onChangeText={setDuration} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><Field label="מחיר (₪)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" /></View>
        </View>
        <Button title="הוספה" onPress={add} />
      </Card>
    </Screen>
  );
}
