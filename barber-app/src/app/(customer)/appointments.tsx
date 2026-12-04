import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Button, Card, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { SHOP } from '../../lib/shop';
import { dayLabel, fmtDate, fmtTime } from '../../lib/slots';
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
    Alert.alert('ביטול תור', `לבטל את התור ב${a.shop_name}?`, [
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

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 20, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      {items.length === 0 && !refreshing ? (
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>אין לך תורים קרובים</Text>
          <Muted>קובעים תור חדש בכמה לחיצות.</Muted>
          <Button title="קביעת תור" onPress={() => router.push(`/book/${SHOP.slug}`)} />
        </Card>
      ) : null}

      {items.map((a) => {
        const start = new Date(a.starts_at);
        return (
          <Card key={a.id}>
            <Text style={{ fontSize: 22, fontWeight: '900', color: colors.text }}>
              {dayLabel(start)} {fmtDate(start)} · {fmtTime(start)}
            </Text>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{a.shop_name}</Text>
            <Muted>{a.service_name}</Muted>
            {a.shop_address ? <Muted>{a.shop_address}</Muted> : null}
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
    </ScrollView>
  );
}
