import { BitButton } from '../../components/BitButton';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { dayLabel, dayName, fmtDate, fmtTime } from '../../lib/slots';
import { SHOP } from '../../lib/shop';
import { feature } from '../../lib/currentShop';
import { friendlyError, supabase, type MyAppointment, type RescheduleRequest } from '../../lib/supabase';
import { colors, themed } from '../../lib/theme';
import { notify, ask } from '../../lib/dialog';

export default function MyAppointments() {
  const { session } = useAuth();
  const [items, setItems] = useState<MyAppointment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [bitUrl, setBitUrl] = useState<string | null>(null);
  const [features, setFeatures] = useState<Record<string, unknown> | null>(null);
  const [requests, setRequests] = useState<RescheduleRequest[]>([]);

  const load = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    const { data, error } = await supabase.rpc('my_appointments');
    setRefreshing(false);
    if (error) return notify('שגיאה', friendlyError(error));
    setItems(((data as MyAppointment[]) ?? []).filter((a) => a.shop_slug === SHOP.slug));
    // קישור התשלום של המספרה + בקשות לשינוי תור שעוד מחכות (אם עדכון 008 לא הורץ — פשוט בלי)
    const [shopRes, reqRes] = await Promise.all([
      supabase.from('shops').select('*').eq('slug', SHOP.slug).maybeSingle(),
      supabase.from('reschedule_requests').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    const sd = shopRes.data as { bit_url?: string | null; features?: Record<string, unknown> | null } | null;
    setBitUrl(feature(sd, 'bit') ? sd?.bit_url ?? null : null);
    setFeatures(sd?.features ?? null);
    setRequests(reqRes.error ? [] : ((reqRes.data as RescheduleRequest[]) ?? []));
  }, [session]);

  // שינוי תור: חוזרים ללוח לבחירת שעה חדשה. בשעה הקרובה — השינוי עובר לאישור המספרה
  async function change(a: MyAppointment) {
    const soon = new Date(a.starts_at).getTime() - Date.now() <= 60 * 60000;
    if (soon && !(await ask('התור בשעה הקרובה', 'התור שלך בטווח של השעה הקרובה, ולכן השינוי יעבור לאישור המספרה. לבחור שעה חדשה?', 'בחירת שעה', 'חזרה'))) return;
    router.push({ pathname: '/book/[slug]', params: { slug: SHOP.slug, move: a.id } });
  }

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function cancel(a: MyAppointment) {
    if (!(await ask('ביטול תור', `לבטל את התור של ${fmtDate(new Date(a.starts_at))} בשעה ${fmtTime(new Date(a.starts_at))}?`, 'כן, לבטל'))) return;
    const { error } = await supabase.rpc('cancel_my_appointment', { p_id: a.id });
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  if (!session) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>התורים שלך יופיעו כאן</Text>
          <Muted>התחברו כדי לראות ולבטל תורים.</Muted>
          <Button title="כניסה" onPress={() => router.push('/login')} />
        </Card>
      </Screen>
    );
  }

  const now = Date.now();
  const upcoming = items.filter((a) => a.status === 'booked' && new Date(a.ends_at).getTime() > now).reverse();
  const past = items.filter((a) => !upcoming.includes(a));
  const came = items.filter((a) => a.status === 'booked' && new Date(a.ends_at).getTime() <= now).length;
  const cancelled = items.filter((a) => a.status === 'cancelled').length;
  const total = upcoming.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
  // הבקשה האחרונה לכל תור (מחכה / לא אושרה)
  const lastRequest = (id: string) => requests.find((r) => r.appointment_id === id);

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

      {bitUrl && upcoming.length > 0 && total > 0 ? (
        <Card style={{ gap: 10 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>תשלום</Text>
          <Muted>{upcoming.length > 1 ? `סה״כ על ${upcoming.length} התורים הקרובים` : 'על התור הקרוב'}</Muted>
          <Text style={{ fontSize: 34, fontWeight: '900', color: colors.text }}>₪{total}</Text>
          <BitButton url={bitUrl} amount={total} />
          <Muted>באפליקציית ביט מקלידים את הסכום: ₪{total}</Muted>
        </Card>
      ) : null}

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
            {(() => {
              const r = lastRequest(a.id);
              if (r?.status === 'pending') {
                const t = new Date(r.new_starts_at);
                return <Text style={styles.pending}>⏳ ביקשת לשנות ל{dayLabel(t)} {fmtDate(t)} · {fmtTime(t)} — ממתין לאישור המספרה</Text>;
              }
              if (r?.status === 'rejected' && Date.now() - new Date(r.created_at).getTime() < 24 * 3600000) {
                return <Text style={[styles.pending, { color: colors.danger, backgroundColor: '#FBE6EC' }]}>הבקשה לשינוי התור לא אושרה — התור נשאר בשעה הזאת</Text>;
              }
              return null;
            })()}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {feature({ features }, 'reschedule') ? (
                <View style={{ flex: 1 }}>
                  <Button title="שינוי תור" onPress={() => change(a)} />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button title="ביטול התור" variant="outline" onPress={() => cancel(a)} />
              </View>
            </View>
            {a.shop_phone ? (
              <Button title="התקשרות למספרה" variant="outline" onPress={() => Linking.openURL(`tel:${a.shop_phone}`)} />
            ) : null}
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

const styles = themed(() => StyleSheet.create({
  stats: { flexDirection: 'row', paddingVertical: 20 },
  pending: { color: '#8A5A00', backgroundColor: '#FFF4D6', borderRadius: 10, padding: 10, fontWeight: '700', fontSize: 14, textAlign: 'right' },
  h: { fontSize: 19, fontWeight: '800', color: colors.text, marginTop: 6 },
  histRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
}));
