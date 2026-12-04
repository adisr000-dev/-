import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Chip, Muted } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { dayLabel, endOfDay, fmtDate, fmtTime, nextDays, startOfDay } from '../../lib/slots';
import { friendlyError, supabase, type Appointment, type Staff } from '../../lib/supabase';
import { colors } from '../../lib/theme';

export default function Agenda() {
  const { shop } = useAuth();
  const [day, setDay] = useState(startOfDay(new Date()));
  const [items, setItems] = useState<Appointment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [team, setTeam] = useState<Staff[]>([]);
  const [who, setWho] = useState<string | null>(null);
  const days = nextDays(14);

  const load = useCallback(async () => {
    if (!shop) return;
    setRefreshing(true);
    const { data, error } = await supabase
      .from('appointments').select('*')
      .eq('shop_id', shop.id).eq('status', 'booked')
      .gte('starts_at', startOfDay(day).toISOString())
      .lte('starts_at', endOfDay(day).toISOString())
      .order('starts_at');
    setRefreshing(false);
    if (error) return Alert.alert('שגיאה', friendlyError(error));
    setItems((data as Appointment[]) ?? []);
    const { data: st } = await supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort').order('created_at');
    setTeam((st as Staff[]) ?? []);
  }, [shop, day]);

  const shown = who ? items.filter((a) => a.staff_id === who) : items;

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function cancel(a: Appointment) {
    const doCancel = async () => {
      const { error } = await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', a.id);
      if (error) return Alert.alert('שגיאה', friendlyError(error));
      load();
    };
    Alert.alert('ביטול תור', `לבטל את התור של ${a.customer_name} ב-${fmtTime(new Date(a.starts_at))}?`, [
      { text: 'לא', style: 'cancel' },
      { text: 'כן, לבטל', style: 'destructive', onPress: doCancel },
    ]);
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 20, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map((d) => (
          <Chip
            key={d.toISOString()}
            label={`${dayLabel(d)} ${fmtDate(d)}`}
            selected={d.getTime() === day.getTime()}
            onPress={() => setDay(d)}
          />
        ))}
      </ScrollView>

      {team.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="כולם" selected={!who} onPress={() => setWho(null)} />
          {team.map((t) => <Chip key={t.id} label={t.name} selected={who === t.id} onPress={() => setWho(t.id)} />)}
        </ScrollView>
      )}

      <Muted>{shown.length === 0 ? 'אין תורים ביום הזה' : `${shown.length} תורים`}</Muted>

      {shown.map((a) => (
        <Card key={a.id} style={styles.row}>
          <View style={styles.time}>
            <Text style={styles.timeText}>{fmtTime(new Date(a.starts_at))}</Text>
            <Text style={styles.timeEnd}>{fmtTime(new Date(a.ends_at))}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>{a.customer_name}</Text>
            <Muted>{a.service_name}{team.length > 1 ? ` · ${a.staff_name}` : ''}</Muted>
            <Pressable onPress={() => Linking.openURL(`tel:${a.customer_phone}`)}>
              <Text style={styles.phone}>{a.customer_phone}</Text>
            </Pressable>
          </View>
          <View style={{ width: 90 }}>
            <Button title="ביטול" variant="outline" onPress={() => cancel(a)} />
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  time: { alignItems: 'center', minWidth: 56 },
  timeText: { fontSize: 20, fontWeight: '800', color: colors.text },
  timeEnd: { fontSize: 13, color: colors.muted },
  name: { fontSize: 17, fontWeight: '700', color: colors.text },
  phone: { fontSize: 15, color: colors.accent, fontWeight: '600' },
});
