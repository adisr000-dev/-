import { BitButton } from '../../components/BitButton';
import Feather from '@expo/vector-icons/Feather';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/T';
import { Stepper } from '../../components/AppointmentEditor';
import { Button, Card, Chip, Field, Loading, Muted, Screen, Title } from '../../components/ui';
import { WeekSlots } from '../../components/WeekSlots';
import { withHoliday } from '../../lib/holidays';
import { breakBusy, type ShopBreak } from '../../lib/breaks';
import {
  addDays, availableSlotsByStaffHours, DAY_LETTERS, durationFor, durationRange, hoursForStaff, isoDate, mergeHours, staffForService, staffStep, dayLabel, fmtDate, fmtTime, startOfDay, weekStart, type Range, type StaffSlot,
} from '../../lib/slots';
import { useAuth } from '../../lib/auth';
import { customerEnter } from '../../lib/customerAuth';
import { chooseShop, feature } from '../../lib/currentShop';
import { IS_MULTI, SHOP } from '../../lib/shop';
import { friendlyError, supabase, type Appointment, type BusySlot, type Service, type ServiceDuration, type ServiceStaff, type Shop, type Staff, type StaffHours, type WorkingHours } from '../../lib/supabase';
import { colors, themed } from '../../lib/theme';

// דף ציבורי ללקוחות — עובד גם באפליקציה וגם כאתר (בלי הורדה)
export default function Book() {
  const { slug, staff: staffParam, move } = useLocalSearchParams<{ slug: string; staff?: string; move?: string }>();
  const { session, profile, refresh } = useAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<WorkingHours[]>([]);
  const [team, setTeam] = useState<Staff[]>([]);
  const [links, setLinks] = useState<ServiceStaff[]>([]);
  const [durs, setDurs] = useState<ServiceDuration[]>([]); // זמן אישי של איש צוות לשירות
  const [breaks, setBreaks] = useState<ShopBreak[]>([]); // זמני הפסקות של העסק
  const [staffHours, setStaffHours] = useState<StaffHours[]>([]);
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
  const [editMe, setEditMe] = useState(false);
  const [guest, setGuest] = useState(false); // הטלפון רשום ממכשיר אחר — התור נקבע, והמכשיר מחכה לאישור העסק
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  // שינוי תור קיים (הגיע מ"התורים שלי"): התור הישן, והאם השינוי עבר לאישור המספרה
  const [moving, setMoving] = useState<Appointment | null>(null);
  const [requested, setRequested] = useState(false);
  const [count, setCount] = useState(1); // כמה תורים ברצף (למשל אבא ושני ילדים)
  // רשימת המתנה
  const [waitOpen, setWaitOpen] = useState(false);
  const [waitDay, setWaitDay] = useState<Date | 'week'>('week');
  const [waitNote, setWaitNote] = useState('');
  const [waitDone, setWaitDone] = useState(false);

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
      // Torim: לקוח שהגיע מקישור של עסק — האפליקציה עוברת לעסק הזה
      if (IS_MULTI && SHOP.slug !== s.slug) await chooseShop(s as Shop);
      setShop(s as Shop);
      const [sv, hr, st, ln, sh, du, br] = await Promise.all([
        supabase.from('services').select('*').eq('shop_id', s.id).eq('active', true).order('created_at'),
        supabase.from('working_hours').select('*').eq('shop_id', s.id),
        supabase.from('staff').select('*').eq('shop_id', s.id).eq('active', true).order('sort').order('created_at'),
        supabase.from('service_staff').select('*').eq('shop_id', s.id),
        supabase.from('staff_hours').select('*').eq('shop_id', s.id),
        supabase.from('service_durations').select('*').eq('shop_id', s.id),
        supabase.from('shop_breaks').select('*').eq('shop_id', s.id),
      ]);
      setBreaks((br.error ? [] : (br.data as ShopBreak[])) ?? []);
      setServices((sv.data as Service[]) ?? []);
      setHours((hr.data as WorkingHours[]) ?? []);
      setTeam((st.data as Staff[]) ?? []);
      setLinks((ln.data as ServiceStaff[]) ?? []);
      setStaffHours((sh.data as StaffHours[]) ?? []);
      setDurs((du.error ? [] : (du.data as ServiceDuration[])) ?? []);
    })();
  }, [slug]);

  // מצב שינוי תור: טוענים את התור הישן ובוחרים מראש את השירות ואיש הצוות שלו
  useEffect(() => {
    if (!move || !session || !services.length) return;
    (async () => {
      const { data } = await supabase.from('appointments').select('*').eq('id', move).eq('status', 'booked').maybeSingle();
      const a = data as Appointment | null;
      if (!a) return setError('התור לא נמצא (אולי הוא כבר בוטל).');
      setMoving(a);
      const sv = services.find((x) => x.id === a.service_id);
      if (sv) setService(sv);
      setMember(a.staff_id);
    })();
  }, [move, session, services]);
  const movingSoon = !!moving && new Date(moving.starts_at).getTime() - Date.now() <= 60 * 60000;

  const loadBusy = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.rpc('get_busy_slots', {
      p_shop_id: shop.id, p_from: week.toISOString(), p_to: addDays(week, 7).toISOString(),
    });
    setBusy(((data as BusySlot[]) ?? [])
      // התור הישן של הלקוח לא חוסם את השעות שלידו (הוא יתבטל כשהשינוי יאושר)
      .filter((b) => !(moving && b.staff_id === moving.staff_id && new Date(b.starts_at).getTime() === new Date(moving.starts_at).getTime()))
      .map((b) => ({ staffId: b.staff_id, start: new Date(b.starts_at), end: new Date(b.ends_at) })));
    setBusyFor(week.getTime());
  }, [shop, week, moving]);

  useEffect(() => { loadBusy(); }, [loadBusy]);

  // אנשי הצוות שמבצעים את השירות שנבחר
  const eligible = useMemo(() => (service ? staffForService(service.id, team, links) : team), [service, team, links]);
  // מי שבחר איש צוות מסוים (מדף הבית) רואה רק את השירותים שהוא מבצע
  const visibleServices = useMemo(
    () => (staffParam ? services.filter((sv) => staffForService(sv.id, team, links).some((t) => t.id === staffParam)) : services),
    [services, team, links, staffParam],
  );
  // כשמחליפים שירות: אם יש רק אחד שמבצע אותו בוחרים אותו, ואם מי שנבחר לא מבצע אותו מאפסים
  useEffect(() => {
    if (!service) return;
    if (eligible.length === 1) setMember(eligible[0].id);
    else setMember((m) => (m && m !== 'any' && !eligible.some((t) => t.id === m) ? null : m));
  }, [service, eligible]);

  const chosen = useMemo(
    () => (member === 'any' ? eligible : eligible.filter((t) => t.id === member)),
    [member, eligible],
  );
  // שעות הפעילות שמוצגות בלוח = איחוד השעות של מי שנבחר
  const gridHours = useMemo(
    () => [0, 1, 2, 3, 4, 5, 6].map((w) => ({
      shop_id: shop?.id ?? '', weekday: w,
      ...mergeHours(chosen.map((t) => hoursForStaff(t.id, w, staffHours, hours))),
    })),
    [chosen, staffHours, hours, shop],
  );

  // לכל יום בשבוע: השעות הפנויות (עד 60 יום קדימה)
  const weekSlots = useMemo(() => {
    if (!service || !member || !chosen.length || busyFor !== week.getTime()) return [];
    const limit = addDays(new Date(), 60);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(week, i);
      const people = chosen.map((t) => ({ id: t.id, hours: withHoliday(d, hoursForStaff(t.id, d.getDay(), staffHours, hours), shop), duration: durationFor(service, t.id, durs) * count, step: staffStep(t.id, services, links, durs, team) }));
      const withBreaks = [...busy, ...breakBusy(d, people.map((p) => p.id), breaks, shop?.breaks_enabled)];
      return availableSlotsByStaffHours(d, people, service.duration_min * count, withBreaks).filter((x) => x.start <= limit);
    });
  }, [service, week, hours, staffHours, busy, busyFor, member, chosen, count, durs, services, links, team, shop, breaks]);

  const thisWeek = weekStart(new Date());

  // אין תורים בשבוע הנוכחי: הלוח מציג הודעה וכפתור "קפוץ לשבוע הבא" (בלי קפיצה אוטומטית)
  const canPrev = week > thisWeek;
  const canNext = addDays(week, 7) <= addDays(new Date(), 60);

  const memberName = (id: string) => team.find((t) => t.id === id)?.name ?? '';

  // מוודא שהלקוח מחובר: שם + טלפון בלבד, בלי סיסמה (המכשיר נזכר אוטומטית).
  // טלפון שרשום ממכשיר אחר: אפשר לקבוע תור בכל זאת, והמספרה מאשרת את המכשיר החדש
  async function ensureSession(needAccount = false): Promise<string | null> {
    if (name.trim().length < 2) return 'נא למלא שם.';
    if (!/^[0-9+\- ]{9,15}$/.test(phone.trim())) return 'נא למלא מספר טלפון תקין.';
    if (session) return null;
    try {
      const res = await customerEnter(shop!.slug, name, phone);
      if (res === 'pending') {
        setGuest(true);
        if (needAccount) return 'המספר הזה רשום מטלפון אחר. שלחנו לעסק בקשה לאשר את הטלפון הזה — נסו שוב אחרי האישור.';
        return null;
      }
      await refresh();
      return null;
    } catch (se) {
      return friendlyError(se);
    }
  }

  async function confirm() {
    setError('');
    setSending(true);
    if (moving) {
      const args = { p_id: moving.id, p_starts_at: slot!.toISOString(), p_staff_id: member === 'any' ? null : picked?.staffId ?? member };
      const { error: e } = await supabase.rpc(movingSoon ? 'request_reschedule' : 'reschedule_my_appointment', args);
      setSending(false);
      if (e) { setError(friendlyError(e)); loadBusy(); return; }
      setRequested(movingSoon);
      setDone(true);
      return;
    }
    const err = await ensureSession();
    if (err) { setSending(false); return setError(err); }
    // כמה תורים ברצף, אצל אותו איש צוות. אם אחד נכשל — מבטלים את מה שכבר נקבע
    const ids: string[] = [];
    const len = durationFor(service!, picked!.staffId, durs);
    for (let k = 0; k < count; k++) {
      const { data, error: e } = await supabase.rpc('book_appointment', {
        p_shop_id: shop!.id, p_service_id: service!.id,
        p_starts_at: new Date(slot!.getTime() + k * len * 60000).toISOString(),
        p_staff_id: count > 1 ? picked!.staffId : member === 'any' ? null : member,
        p_customer_name: name.trim(), p_customer_phone: phone.trim(),
      });
      if (e) {
        for (const id of ids) await supabase.rpc('cancel_my_appointment', { p_id: id });
        setSending(false);
        setError(friendlyError(e));
        loadBusy();
        return;
      }
      ids.push(data as string);
    }
    setSending(false);
    setDone(true);
  }

  async function joinWaitlist() {
    setError('');
    setSending(true);
    const err = await ensureSession(true);
    if (err) { setSending(false); return setError(err); }
    const from = waitDay === 'week' ? (week < startOfDay(new Date()) ? startOfDay(new Date()) : week) : waitDay;
    const to = waitDay === 'week' ? addDays(week, 6) : waitDay;
    const { error: e } = await supabase.from('waitlist').insert({
      shop_id: shop!.id, customer_name: name.trim(), customer_phone: phone.trim(),
      service_id: service?.id ?? null, service_name: service?.name ?? '',
      staff_id: member && member !== 'any' ? member : null,
      from_date: isoDate(from), to_date: isoDate(to), note: waitNote.trim() || null,
    });
    setSending(false);
    if (e) return setError(friendlyError(e));
    setWaitDone(true);
  }


  if (notFound) return <Screen><Title>העסק לא נמצא</Title><Muted>בדקו את הקישור.</Muted></Screen>;
  if (!shop) return <Loading />;

  if (done && slot && service && moving) {
    return (
      <Screen>
        <Stack.Screen options={{ title: shop.name }} />
        <Title>{requested ? 'הבקשה נשלחה ⏳' : 'התור שונה ✓'}</Title>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{service.name}</Text>
          <Muted>{requested ? 'ביקשת לשנות ל' : ''}{dayLabel(slot)} {fmtDate(slot)} בשעה {fmtTime(slot)}</Muted>
          {requested ? <Muted>התור שלך בשעה הקרובה, לכן השינוי עבר לאישור העסק. תקבל/י הודעה כשיאשרו. עד אז התור הקודם נשאר.</Muted> : null}
        </Card>
        <Button title="לתורים שלי" onPress={() => router.replace('/(customer)/appointments')} />
      </Screen>
    );
  }

  if (done && slot && service) {
    return (
      <Screen>
        <Stack.Screen options={{ title: shop.name }} />
        <Title>התור נקבע ✓</Title>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{count > 1 ? `${count} × ${service.name}` : service.name}</Text>
          <Muted>{dayLabel(slot)} {fmtDate(slot)} בשעה {fmtTime(slot)}{count > 1 ? ` (עד ${fmtTime(new Date(slot.getTime() + count * durationFor(service, picked?.staffId, durs) * 60000))})` : ''}</Muted>
          {picked && team.length > 1 ? <Muted>אצל {memberName(picked.staffId)}</Muted> : null}
          {shop.address ? <Muted>{shop.address}</Muted> : null}
          {shop.phone ? <Muted>לשינוי או ביטול: {shop.phone}</Muted> : null}
        </Card>
        {guest ? (
          <Card style={{ backgroundColor: '#FFF4D6' }}>
            <Muted>המספר שלך רשום מטלפון אחר. שלחנו ל{shop.name} בקשה לאשר את הטלפון הזה — אחרי האישור התורים יופיעו גם כאן.</Muted>
          </Card>
        ) : null}
        {shop.bit_url && feature(shop, 'bit') && service.price > 0 ? (
          <Card style={{ gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>לתשלום: ₪{service.price * count}</Text>
            <BitButton url={shop.bit_url!} amount={service.price * count} />
            <Muted>באפליקציית ביט מקלידים את הסכום: ₪{service.price * count}</Muted>
          </Card>
        ) : null}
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

      {move ? (
        <Card style={{ borderColor: colors.accent, borderWidth: 2, gap: 6 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>שינוי תור</Text>
          {moving ? <Muted>{`התור הנוכחי: ${moving.service_name} · ${dayLabel(new Date(moving.starts_at))} ${fmtDate(new Date(moving.starts_at))} · ${fmtTime(new Date(moving.starts_at))} · אצל ${moving.staff_name}`}</Muted> : null}
          {!session ? <Muted>צריך להתחבר כדי לשנות תור.</Muted> : null}
          {movingSoon ? (
            <Text style={{ color: '#8A5A00', backgroundColor: '#FFF4D6', borderRadius: 10, padding: 10, fontWeight: '700' }}>
              התור שלך בטווח של השעה הקרובה — השינוי יעבור לאישור העסק.
            </Text>
          ) : <Muted>בחרו שעה חדשה. התור הקודם יתבטל אוטומטית.</Muted>}
        </Card>
      ) : null}
      {!move && <Section n={1} title="בחרו שירות">
        <View style={{ gap: 8 }}>
          {groupByCategory(visibleServices).map(([cat, list]) => (
            <View key={cat || '-'} style={{ gap: 8 }}>
              {cat ? <Text style={{ fontSize: 15, fontWeight: '800', color: colors.accent, marginTop: 6 }}>{cat}</Text> : null}
              {list.map((s) => (
                <Pressable key={s.id} onPress={() => { setService(s); setSlot(null); }}>
                  <Card style={service?.id === s.id ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
                    <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{s.name}</Text>
                    <Muted>₪{s.price} · {durationRange(s, (member && member !== 'any' ? [member] : staffForService(s.id, team, links).map((t) => t.id)), durs)} דק׳</Muted>
                  </Card>
                </Pressable>
              ))}
            </View>
          ))}
          {service && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>כמה תורים?</Text>
                <Muted style={{ fontSize: 13 }}>למשל לך ולילדים — התורים ייקבעו ברצף</Muted>
              </View>
              <Stepper value={count} onChange={(n) => { setCount(n); setSlot(null); }} max={4} />
            </View>
          )}
        </View>
      </Section>}

      {service && team.length > 1 && eligible.length > 0 && (
        <Section n={2} title="אצל מי?">
          <View style={{ gap: 10 }}>
            {/* כשרק איש צוות אחד מבצע את השירות — הוא מוצג ומסומן קבוע */}
            {eligible.length > 1 && (
              <StaffRow label="תמצא לי תור מהיר" fast selected={member === 'any'} onPress={() => { setMember('any'); setSlot(null); }} />
            )}
            {eligible.map((t) => (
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
            hours={gridHours}
            rules={shop}
            slots={weekSlots}
            selected={slot}
            onPick={(p) => { setError(''); setPicked(p); }}
            onPrev={canPrev ? () => { setWeek(addDays(week, -7)); setSlot(null); } : undefined}
            onNext={canNext ? () => { setWeek(addDays(week, 7)); setSlot(null); } : undefined}
            current={week.getTime() === thisWeek.getTime()}
            onWaitlist={feature(shop, 'waitlist') ? () => { setError(''); setWaitDone(false); setWaitDay('week'); setWaitOpen(true); } : undefined}
          />
          {/* בכל שבוע: כפתור ברור לרשימת ההמתנה */}
          {feature(shop, 'waitlist') && <Pressable onPress={() => { setError(''); setWaitDone(false); setWaitDay('week'); setWaitOpen(true); }} style={sheet.waitLink} accessibilityRole="button">
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>לא מצאתם תור שמתאים?</Text>
            <Muted>נעדכן אתכם כשמתפנה תור</Muted>
            <View style={sheet.waitBtn}>
              <Feather name="bell" size={18} color={colors.primaryText} />
              <Text style={{ fontSize: 16, fontWeight: '800', color: colors.primaryText }}>הצטרפות לרשימת ההמתנה</Text>
            </View>
          </Pressable>}
        </Section>
      )}

      {/* רשימת המתנה */}
      <Modal visible={waitOpen} transparent animationType="fade" onRequestClose={() => setWaitOpen(false)}>
        <Pressable style={sheet.backdrop} onPress={() => setWaitOpen(false)}>
          <Pressable style={sheet.card} onPress={() => {}}>
            <ScrollView contentContainerStyle={sheet.cardBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {waitDone ? (
              <>
                <Text style={sheet.title}>נרשמתם לרשימת ההמתנה ✓</Text>
                <Muted>העסק קיבל את הבקשה ויחזור אליכם כשמתפנה תור.</Muted>
                <Button title="סגירה" onPress={() => setWaitOpen(false)} />
              </>
            ) : (
              <>
                <Text style={sheet.title}>רשימת המתנה</Text>
                <Muted>{service ? service.name : ''}</Muted>
                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>מתי מתאים לכם?</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Chip label="כל השבוע" selected={waitDay === 'week'} onPress={() => setWaitDay('week')} />
                  {Array.from({ length: 7 }, (_, i) => addDays(week, i))
                    .filter((d) => d >= startOfDay(new Date()))
                    .map((d) => (
                      <Chip
                        key={d.getTime()}
                        label={`${DAY_LETTERS[d.getDay()]} ${fmtDate(d)}`}
                        selected={waitDay !== 'week' && waitDay.getTime() === d.getTime()}
                        onPress={() => setWaitDay(d)}
                      />
                    ))}
                </View>
                <Field label="שם מלא" value={name} onChangeText={setName} autoComplete="name" />
                <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
                <Field label="הערה (לא חובה)" value={waitNote} onChangeText={setWaitNote} placeholder="למשל: רק אחרי 16:00" />
                {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
                <Button title="הצטרפות לרשימת ההמתנה" onPress={joinWaitlist} loading={sending} />
              </>
            )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* אישור התור — נפתח מעל הלוח אחרי בחירת משבצת */}
      <Modal visible={!!slot} transparent animationType="fade" onRequestClose={() => setSlot(null)}>
        <Pressable style={sheet.backdrop} onPress={() => setSlot(null)}>
          <Pressable style={sheet.card} onPress={() => {}}>
            <ScrollView contentContainerStyle={sheet.cardBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {slot && service && (
              <>
                <View style={sheet.when}>
                  <Text style={sheet.time}>{fmtTime(slot)}</Text>
                  <Text style={sheet.date}>{`${dayLabel(slot)} · ${fmtDate(slot)}`}</Text>
                </View>
                <View style={sheet.details}>
                  <Detail label="שירות" value={`${count > 1 ? `${count} × ` : ''}${service.name}`} />
                  <Detail label="משך" value={`${durationFor(service, picked?.staffId, durs) * count} דק׳`} />
                  <Detail label="מחיר" value={`₪${service.price * count}`} />
                  {picked ? <Detail label="אצל" value={memberName(picked.staffId)} /> : null}
                </View>
                  {moving ? (
                    <>
                      {movingSoon ? <Muted>התור בשעה הקרובה — הבקשה תישלח לאישור העסק.</Muted> : <Muted>התור הקודם ({fmtTime(new Date(moving.starts_at))}) יתבטל.</Muted>}
                      {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
                      <Button title={movingSoon ? 'שליחת בקשה לשינוי' : 'אישור שינוי התור'} onPress={confirm} loading={sending} />
                    </>
                  ) : <>
                    {session && !editMe && name.trim() && phone.trim() ? (
                      <Pressable onPress={() => setEditMe(true)} style={sheet.me}>
                        <Text style={sheet.meText} numberOfLines={1}>{`על שם: ${name} · ${phone}`}</Text>
                        <Text style={sheet.meEdit}>שינוי</Text>
                      </Pressable>
                    ) : <>
                      <Field label="שם מלא" value={name} onChangeText={setName} autoComplete="name" />
                      <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
                    </>}
                    {!session && <Muted style={{ fontSize: 13 }}>בלי סיסמה — בפעם הבאה תהיו מחוברים אוטומטית.</Muted>}
                    {error ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{error}</Text> : null}
                    <Button title={count > 1 ? `אישור וקביעת ${count} תורים` : 'אישור וקביעת התור'} onPress={confirm} loading={sending} />
                  </>}
                <Button title="בחירת שעה אחרת" variant="outline" onPress={() => setSlot(null)} />
              </>
            )}
            </ScrollView>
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

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={sheet.row}>
      <Text style={sheet.rowLabel}>{label}</Text>
      <Text style={sheet.rowValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const sheet = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  card: {
    backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    width: '100%', maxWidth: 560, alignSelf: 'center', maxHeight: '94%',
  },
  // התוכן נגלל אם המסך נמוך (למשל במחשב) — כך השעה למעלה תמיד נראית
  cardBody: { padding: 22, paddingBottom: 40, gap: 12 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  when: { alignItems: 'center', gap: 2, paddingVertical: 4 },
  time: { fontSize: 44, fontWeight: '800', color: colors.text, letterSpacing: 1 },
  date: { fontSize: 18, fontWeight: '700', color: colors.text },
  details: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 12 },
  rowLabel: { fontSize: 14, color: colors.muted },
  rowValue: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1, textAlign: 'left' },
  me: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 4 },
  meText: { fontSize: 13, color: colors.muted, flexShrink: 1 },
  meEdit: { fontSize: 13, fontWeight: '700', color: colors.text, textDecorationLine: 'underline' },
  waitLink: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6, alignItems: 'center' },
  waitBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 22, marginTop: 4 },
}));

// מקבץ שירותים לפי קטגוריה, בסדר שבו הקטגוריות מופיעות
function groupByCategory(list: Service[]): [string, Service[]][] {
  const map = new Map<string, Service[]>();
  for (const s of list) {
    const k = s.category?.trim() ?? '';
    map.set(k, [...(map.get(k) ?? []), s]);
  }
  return [...map.entries()];
}
