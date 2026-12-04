import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Field, Loading, Muted, Screen, Title } from '../../components/ui';
import { WeekSlots } from '../../components/WeekSlots';
import {
  addDays, availableSlotsForStaff, dayLabel, fmtDate, fmtTime, weekStart, type Range, type StaffSlot,
} from '../../lib/slots';
import { useAuth } from '../../lib/auth';
import { friendlyError, supabase, type BusySlot, type Service, type Shop, type Staff, type WorkingHours } from '../../lib/supabase';
import { colors } from '../../lib/theme';

// דף ציבורי ללקוחות — עובד גם באפליקציה וגם כאתר (בלי הורדה)
export default function Book() {
  const { slug, staff: staffParam } = useLocalSearchParams<{ slug: string; staff?: string }>();
  const { session, profile } = useAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<WorkingHours[]>([]);
  const [team, setTeam] = useState<Staff[]>([]);
  // null = טרם נבחר, 'any' = "תמצא לי תור מהיר"
  const [member, setMember] = useState<string | null>(staffParam ?? null);
  const [notFound, setNotFound] = useState(false);

  const [service, setService] = useState<Service | null>(null);
  const [week, setWeek] = useState(() => weekStart(new Date()));
  const [busy, setBusy] = useState<(Range & { staffId: string })[]>([]);
  const [busyFor, setBusyFor] = useState(0); // לאיזה שבוע נטענו השעות התפוסות
  const [picked, setPicked] = useState<StaffSlot | null>(null);
  const slot = picked?.start ?? null;
  const setSlot = (v: null) => setPicked(v);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  // לקוח מחובר — ממלאים את הפרטים שלו אוטומטית
  useEffect(() => {
    if (profile?.role === 'customer') {
      setName((n) => n || profile.full_name || '');
      setPhone((p) => p || profile.phone || '');
    }
  }, [profile]);

  useEffect(() => {
    (async () => {
      const { data: s } = await supabase.from('shops').select('*').eq('slug', String(slug).toLowerCase()).maybeSingle();
      if (!s) return setNotFound(true);
      setShop(s as Shop);
      const [sv, hr, st] = await Promise.all([
        supabase.from('services').select('*').eq('shop_id', s.id).eq('active', true).order('created_at'),
        supabase.from('working_hours').select('*').eq('shop_id', s.id),
        supabase.from('staff').select('*').eq('shop_id', s.id).eq('active', true).order('sort').order('created_at'),
      ]);
      setServices((sv.data as Service[]) ?? []);
      setHours((hr.data as WorkingHours[]) ?? []);
      const t = (st.data as Staff[]) ?? [];
      setTeam(t);
      if (t.length === 1) setMember(t[0].id);
    })();
  }, [slug]);

  const loadBusy = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.rpc('get_busy_slots', {
      p_shop_id: shop.id, p_from: week.toISOString(), p_to: addDays(week, 7).toISOString(),
    });
    setBusy(((data as BusySlot[]) ?? []).map((b) => ({ staffId: b.staff_id, start: new Date(b.starts_at), end: new Date(b.ends_at) })));
    setBusyFor(week.getTime());
  }, [shop, week]);

  useEffect(() => { loadBusy(); }, [loadBusy]);

  // לכל יום בשבוע: השעות הפנויות (עד 60 יום קדימה)
  const weekSlots = useMemo(() => {
    if (!service || !member || busyFor !== week.getTime()) return [];
    const ids = member === 'any' ? team.map((t) => t.id) : [member];
    const limit = addDays(new Date(), 60);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(week, i);
      return availableSlotsForStaff(d, hours.find((h) => h.weekday === d.getDay()), service.duration_min, ids, busy)
        .filter((x) => x.start <= limit);
    });
  }, [service, week, hours, busy, busyFor, member, team]);

  const thisWeek = weekStart(new Date());

  // אם בשבוע הנוכחי כבר אין תורים פנויים (למשל ביום שישי), קופצים לשבוע הבא
  const autoJumped = useRef(false);
  useEffect(() => {
    if (autoJumped.current || !service || !member || !hours.length || week.getTime() !== thisWeek.getTime()) return;
    if (weekSlots.length && weekSlots.every((d) => d.length === 0)) {
      autoJumped.current = true;
      setWeek(addDays(thisWeek, 7));
    }
  }, [weekSlots, service, member, hours, week, thisWeek]);
  const canPrev = week > thisWeek;
  const canNext = addDays(week, 7) <= addDays(new Date(), 60);

  const memberName = (id: string) => team.find((t) => t.id === id)?.name ?? '';

  async function confirm() {
    setError('');
    if (name.trim().length < 2) return setError('נא למלא שם.');
    if (!/^[0-9+\- ]{9,15}$/.test(phone.trim())) return setError('נא למלא מספר טלפון תקין.');
    setSending(true);
    const { error: e } = await supabase.rpc('book_appointment', {
      p_shop_id: shop!.id, p_service_id: service!.id, p_starts_at: slot!.toISOString(),
      p_staff_id: member === 'any' ? null : member,
      p_customer_name: name.trim(), p_customer_phone: phone.trim(),
    });
    setSending(false);
    if (e) {
      setError(friendlyError(e));
      loadBusy();
      return;
    }
    setDone(true);
  }

  // באפליקציה קובעים תור רק עם חשבון (כדי שהתור יופיע ב"התורים שלי"); באתר אפשר גם כאורח
  const needsLogin = Platform.OS !== 'web' && !session;

  if (notFound) return <Screen><Title>המספרה לא נמצאה</Title><Muted>בדקו את הקישור.</Muted></Screen>;
  if (!shop) return <Loading />;

  if (done && slot && service) {
    return (
      <Screen>
        <Stack.Screen options={{ title: shop.name }} />
        <Title>התור נקבע ✓</Title>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{service.name}</Text>
          <Muted>{dayLabel(slot)} {fmtDate(slot)} בשעה {fmtTime(slot)}</Muted>
          {picked && team.length > 1 ? <Muted>אצל {memberName(picked.staffId)}</Muted> : null}
          {shop.address ? <Muted>{shop.address}</Muted> : null}
          {shop.phone ? <Muted>לשינוי או ביטול: {shop.phone}</Muted> : null}
        </Card>
        {session && profile?.role === 'customer' ? (
          <Button title="לתורים שלי" onPress={() => router.replace('/(customer)/appointments')} />
        ) : (
          <Card>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>רוצים לקבוע בפעם הבאה בלחיצה?</Text>
            <Muted>הורידו את האפליקציה של {shop.name}: כל התורים שלכם במקום אחד, וביטול בקליק.</Muted>
          </Card>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: shop.name }} />
      <Title>{shop.name}</Title>
      {shop.address ? <Muted>{shop.address}</Muted> : null}

      <Section n={1} title="בחרו שירות">
        <View style={{ gap: 8 }}>
          {services.map((s) => (
            <Pressable key={s.id} onPress={() => { setService(s); setSlot(null); }}>
              <Card style={service?.id === s.id ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{s.name}</Text>
                <Muted>₪{s.price} · {s.duration_min} דק׳</Muted>
              </Card>
            </Pressable>
          ))}
        </View>
      </Section>

      {service && team.length > 1 && (
        <Section n={2} title="אצל מי?">
          <View style={{ gap: 10 }}>
            <StaffRow label="תמצא לי תור מהיר" fast selected={member === 'any'} onPress={() => { setMember('any'); setSlot(null); }} />
            {team.map((t) => (
              <StaffRow key={t.id} label={t.name} photo={t.photo_url} selected={member === t.id} onPress={() => { setMember(t.id); setSlot(null); }} />
            ))}
          </View>
        </Section>
      )}

      {service && member && (
        <Section n={team.length > 1 ? 3 : 2} title="בחרו מועד">
          <Muted>המשבצות הצבועות הן התורים הפנויים</Muted>
          <WeekSlots
            start={week}
            hours={hours}
            slots={weekSlots}
            selected={slot}
            onPick={(p) => { setError(''); setPicked(p); }}
            onPrev={canPrev ? () => { setWeek(addDays(week, -7)); setSlot(null); } : undefined}
            onNext={canNext ? () => { setWeek(addDays(week, 7)); setSlot(null); } : undefined}
          />
        </Section>
      )}

      {/* אישור התור — נפתח מעל הלוח אחרי בחירת משבצת */}
      <Modal visible={!!slot} transparent animationType="fade" onRequestClose={() => setSlot(null)}>
        <Pressable style={sheet.backdrop} onPress={() => setSlot(null)}>
          <Pressable style={sheet.card} onPress={() => {}}>
            {slot && service && (
              <>
                <Text style={sheet.title}>{`${dayLabel(slot)} ${fmtDate(slot)} · ${fmtTime(slot)}`}</Text>
                <Muted>{`${service.name} · ${service.duration_min} דק׳ · ₪${service.price}`}{picked && team.length > 1 && member !== 'any' ? ` · אצל ${memberName(picked.staffId)}` : ''}</Muted>
                {needsLogin ? (
                  <>
                    <Muted>כדי לקבוע תור צריך להירשם פעם אחת. השעה שבחרתם תחכה לכם.</Muted>
                    <Button title="להמשך — כניסה / הרשמה" onPress={() => router.push('/login')} />
                  </>
                ) : (
                  <>
                    <Field label="שם מלא" value={name} onChangeText={setName} autoComplete="name" />
                    <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
                    {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
                    <Button title="אישור וקביעת התור" onPress={confirm} loading={sending} />
                  </>
                )}
                <Button title="בחירת שעה אחרת" variant="outline" onPress={() => setSlot(null)} />
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {error && !slot ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
    </Screen>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{n}. {title}</Text>
      {children}
    </View>
  );
}

function StaffRow({ label, photo, fast, selected, onPress }: { label: string; photo?: string | null; fast?: boolean; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderRadius: 40, padding: 6,
        borderWidth: selected ? 2 : 1, borderColor: selected ? colors.primary : colors.border,
      }}
    >
      <View style={{ width: 56, height: 56, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        {photo ? <Image source={{ uri: photo }} style={{ width: 56, height: 56 }} contentFit="cover" /> : <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{fast ? '⚡' : label.slice(0, 1)}</Text>}
      </View>
      <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{label}</Text>
    </Pressable>
  );
}

const sheet = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  card: {
    backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 22, paddingBottom: 40, gap: 12,
    width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
});
