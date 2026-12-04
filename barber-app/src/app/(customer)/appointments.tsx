import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { dayLabel, dayName, fmtDate, fmtTime } from '../../lib/slots';
import { SHOP } from '../../lib/shop';
import { friendlyError, supabase, type MyAppointment } from '../../lib/supabase';
import { colors } from '../../lib/theme';

export default function MyAppointments() {
  const { session } = useAuth();
  const [items, setItems] = useState<MyAppointment[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    const { data, error } = await supabase.rpc('my_appointments');
    setRefreshing(false);
    if (error) return Alert.alert('שגיאה', friendlyError(error));
    setItems(((data as MyAppointment[]) ?? []).filter((a) => a.shop_slug === SHOP.slug));
  }, [session]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  function cancel(a: MyAppointment) {
    Alert.alert('ביטול תור', `לבטל את התור ב${fmtDate(new Date(a.starts_at))} בשעה ${fmtTime(new Date(a.starts_at))}?`, [
      { text: 'לא', style: 'cancel' },
      {
        text: 'כן, לבטל', style: 'destructive', onPress: async () => {
          const { error } = await supabase.rpc('cancel_my_appointment', { p_id: a.id });
          if (error) return Alert.alert('שגיאה', friendlyError(error));
          load();
        },
      },
    ]);
  }

  if (!session) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>התורים שלך יופיעו כאן</Text>
          <Muted>התחברו כדי לראות ולבטל תורים.</Muted>
          <Button title="כניסה / הרשמה" onPress={() => router.push('/login')} />
        </Card>
      </Screen>
    );
  }

  const now = Date.now();
  const upcoming = items.filter((a) => a.status === 'booked' && new Date(a.ends_at).getTime() > now).reverse();
  const past = items.filter((a) => !upcoming.includes(a));
  const came = items.filter((a) => a.status === 'booked' && new Date(a.ends_at).getTime() <= now).length;
  const cancelled = items.filter((a) => a.status === 'cancelled').length;

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 130 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Card style={styles.stats}>
        <Stat n={items.length} label='סה"כ תורים' color={colors.text} />
        <Stat n={came} label="הגעתי" color={colors.success} />
        <Stat n={cancelled} label="בוטלו" color={colors.danger} />
      </Card>

      <Text style={styles.h}>תורים קרובים</Text>
      {upcoming.length === 0 && !refreshing ? (
        <Card>
          <Muted>אין לך תורים קרובים.</Muted>
          <Button title="קביעת תור" onPress={() => router.push(`/book/${SHOP.slug}`)} />
        </Card>
      ) : null}
      {upcoming.map((a) => {
        const start = new Date(a.starts_at);
        return (
          <Card key={a.id}>
            <Text style={{ fontSize: 22, fontWeight: '900', color: colors.text }}>
              {dayLabel(start)} {fmtDate(start)} · {fmtTime(start)}
            </Text>
            <Muted>{a.service_name} · אצל {a.staff_name}</Muted>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {a.shop_phone ? (
                <View style={{ flex: 1 }}>
                  <Button title="התקשרות" variant="outline" onPress={() => Linking.openURL(`tel:${a.shop_phone}`)} />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button title="ביטול התור" variant="outline" onPress={() => cancel(a)} />
              </View>
            </View>
          </Card>
        );
      })}

      {past.length > 0 && <Text style={styles.h}>היסטוריה</Text>}
      {past.map((a) => {
        const start = new Date(a.starts_at);
        return (
          <View key={a.id} style={styles.histRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>יום {dayName(start.getDay())} {fmtDate(start)} · {fmtTime(start)}</Text>
              <Muted>{a.service_name} · {a.staff_name}</Muted>
            </View>
            <Text style={{ color: a.status === 'cancelled' ? colors.danger : colors.success, fontWeight: '700' }}>
              {a.status === 'cancelled' ? 'בוטל' : 'הגעתי'}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ fontSize: 30, fontWeight: '900', color }}>{n}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', paddingVertical: 20 },
  h: { fontSize: 19, fontWeight: '800', color: colors.text, marginTop: 6 },
  histRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
});
