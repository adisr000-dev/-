import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Muted } from '../../components/ui';
import { dayName } from '../../lib/slots';
import { SHOP } from '../../lib/shop';
import { supabase, type Service, type Shop, type WorkingHours } from '../../lib/supabase';
import { colors } from '../../lib/theme';

// מסך הבית של המספרה
export default function Home() {
  const insets = useSafeAreaInsets();
  const [shop, setShop] = useState<Shop | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<WorkingHours[]>([]);

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.from('shops').select('*').eq('slug', SHOP.slug).maybeSingle();
      if (!s) return;
      setShop(s as Shop);
      const [sv, hr] = await Promise.all([
        supabase.from('services').select('*').eq('shop_id', s.id).eq('active', true).order('created_at'),
        supabase.from('working_hours').select('*').eq('shop_id', s.id).order('weekday'),
      ]);
      setServices((sv.data as Service[]) ?? []);
      setHours((hr.data as WorkingHours[]) ?? []);
    })();
  }, []);

  const phone = shop?.phone;
  const address = shop?.address;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 30 }}>
      <View style={{ backgroundColor: colors.primary, paddingTop: insets.top + 40, paddingBottom: 36, paddingHorizontal: 24, gap: 8 }}>
        {/* לחיצה ארוכה על השם = כניסת בעל העסק (נסתר מהלקוחות) */}
        <Pressable onLongPress={() => router.push('/admin')} delayLongPress={1500}>
          <Text style={{ fontSize: 34, fontWeight: '900', color: colors.primaryText }}>{SHOP.name}</Text>
        </Pressable>
        {SHOP.about ? <Text style={{ fontSize: 16, color: colors.primaryText, opacity: 0.8 }}>{SHOP.about}</Text> : null}
      </View>

      <View style={{ padding: 20, gap: 16, marginTop: -24 }}>
        <Card style={{ gap: 12 }}>
          <Button title="קביעת תור" onPress={() => router.push(`/book/${SHOP.slug}`)} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {phone ? (
              <View style={{ flex: 1 }}>
                <Button title="התקשרות" variant="outline" onPress={() => Linking.openURL(`tel:${phone}`)} />
              </View>
            ) : null}
            {address ? (
              <View style={{ flex: 1 }}>
                <Button title="ניווט" variant="outline" onPress={() => Linking.openURL(`https://waze.com/ul?q=${encodeURIComponent(address)}`)} />
              </View>
            ) : null}
            {SHOP.instagram ? (
              <View style={{ flex: 1 }}>
                <Button title="אינסטגרם" variant="outline" onPress={() => Linking.openURL(`https://instagram.com/${SHOP.instagram}`)} />
              </View>
            ) : null}
          </View>
        </Card>

        {services.length > 0 && (
          <Card>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>מחירון</Text>
            {services.map((s) => (
              <View key={s.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 16, color: colors.text }}>{s.name}</Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>₪{s.price}</Text>
              </View>
            ))}
          </Card>
        )}

        {hours.length > 0 && (
          <Card>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>שעות פתיחה</Text>
            {hours.map((h) => (
              <View key={h.weekday} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 16, color: colors.text }}>{dayName(h.weekday)}</Text>
                <Muted>{h.is_open ? `${h.open_time.slice(0, 5)}–${h.close_time.slice(0, 5)}` : 'סגור'}</Muted>
              </View>
            ))}
          </Card>
        )}

        {address ? <Muted style={{ textAlign: 'center' }}>{address}</Muted> : null}
      </View>
    </ScrollView>
  );
}
