import Feather from '@expo/vector-icons/Feather';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { breaksOn, type ShopBreak } from '../../lib/breaks';
import { holidayOf, withHoliday } from '../../lib/holidays';
import { Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '../../components/T';
import { AppointmentEditor, atMinute, type EditorTarget } from '../../components/AppointmentEditor';
import { MonthPicker } from '../../components/MonthPicker';
import { WaitlistSheet } from '../../components/WaitlistSheet';
import { Card, Chip, Muted } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { customersFrom, samePhone, searchBookings, type Customer } from '../../lib/customers';
import { notify } from '../../lib/dialog';
import { onDataChanged } from '../../lib/events';
import {
  addDays, DAY_LETTERS, fmtDate, isoDate, fmtMin, fmtTime, gridRange, hoursForStaff, mergeHours, minutesOfDay, monthName, staffStep, startOfDay, toMin, weekStart,
} from '../../lib/slots';
import { friendlyError, supabase, type Appointment, type RescheduleRequest, type Service, type ServiceDuration, type ServiceStaff, type Staff, type StaffHours, type WorkingHours } from '../../lib/supabase';
import { colors, themed } from '../../lib/theme';
import { START } from '../../lib/i18n';

const DEFAULT_STEP = 15;
const ROW_H = 60; // גובה של רבע שעה — גדול וקריא, כמו ביומן
const FREE = '#E6F6EA'; // משבצת פנויה
const CLOSED = '#FBE6EC'; // מחוץ לשעות הפעילות
const TIME_W = 52;
// צבע לכל איש צוות (בתצוגת "כולם")
const LANE_W = 62; // רוחב עמודה של איש צוות בשבועי + "כולם"
const LANE_COLORS = ['#2563EB', '#DB2777', '#D97706', '#7C3AED', '#059669', '#DC2626'];

type WaitEntry = { id: string; customer_name: string; service_name: string; from_date: string; to_date: string; created_at: string };
const waitDates = (w: WaitEntry) => {
  const a = new Date(`${w.from_date}T00:00:00`), b = new Date(`${w.to_date}T00:00:00`);
  return w.from_date === w.to_date ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`;
};

export default function Calendar() {
  const { shop } = useAuth();
  const [mode, setMode] = useState<'week' | 'day'>('week');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [team, setTeam] = useState<Staff[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<WorkingHours[]>([]);
  const [staffHours, setStaffHours] = useState<StaffHours[]>([]);
  const [breaks, setBreaks] = useState<ShopBreak[]>([]);
  const [links, setLinks] = useState<ServiceStaff[]>([]);
  const [durs, setDurs] = useState<ServiceDuration[]>([]);
  const [who, setWho] = useState<string | null>(null); // null = כולם
  const pickedAll = useRef(false);
  const [items, setItems] = useState<Appointment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Appointment[] | null>(null); // כל התורים של הלקוחות שמתאימים לחיפוש
  const [picked, setPicked] = useState<Customer | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({}); // הערות לפי מזהה תור
  const [jump, setJump] = useState(false);
  const [waitOpen, setWaitOpen] = useState(false);
  const [waitCount, setWaitCount] = useState(0);
  const [requests, setRequests] = useState<RescheduleRequest[]>([]);
  // חלון קופץ כשמישהו חדש נכנס לרשימת ההמתנה (פעם אחת לכל בקשה, נשמר במכשיר)
  const [newWait, setNewWait] = useState<WaitEntry[]>([]);
  const announceWaitlist = useCallback(async (shopId: string, waiting: WaitEntry[]) => {
    const key = `torim-wait-seen-${shopId}`;
    let seen: string[] | null = null;
    try { const raw = await AsyncStorage.getItem(key); seen = raw ? JSON.parse(raw) : null; } catch { /* אין שמור */ }
    const ids = waiting.map((w) => w.id);
    // בפעם הראשונה במכשיר לא מציפים בכל הרשימה הקיימת: רק מי שנכנס ב-24 השעות האחרונות
    const fresh = waiting.filter((w) => seen ? !seen.includes(w.id) : Date.now() - new Date(w.created_at).getTime() < 86400000);
    await AsyncStorage.setItem(key, JSON.stringify(ids)).catch(() => {});
    if (fresh.length) setNewWait(fresh);
  }, []);
  const [devices, setDevices] = useState<{ id: string; name: string; phone: string; created_at: string }[]>([]); // לקוחות שנכנסים מטלפון חדש // לקוחות שמבקשים לשנות תור בשעה הקרובה

  // הגעה מתפריט הצד או מכרטיס לקוח: פתיחת רשימת ההמתנה / תור חדש ללקוח
  const params = useLocalSearchParams<{ wait?: string; bookName?: string; bookPhone?: string; t?: string }>();
  useEffect(() => {
    if (params.wait) { setWaitOpen(true); router.setParams({ wait: undefined }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.wait, params.t]);
  const pendingBook = useRef<{ name: string; phone: string } | null>(null);
  useEffect(() => {
    if (params.bookPhone) {
      pendingBook.current = { name: params.bookName ?? '', phone: params.bookPhone };
      router.setParams({ bookName: undefined, bookPhone: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.bookPhone, params.t]);

  const from = mode === 'week' ? weekStart(anchor) : anchor;
  const to = addDays(from, mode === 'week' ? 7 : 1);

  // הגדרות המספרה: צוות, שירותים, שעות
  const loadSetup = useCallback(async () => {
    if (!shop) return;
    const [st, sv, hr, sh, ln, du, br] = await Promise.all([
      supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort').order('created_at'),
      supabase.from('services').select('*').eq('shop_id', shop.id).eq('active', true).order('created_at'),
      supabase.from('working_hours').select('*').eq('shop_id', shop.id),
      supabase.from('staff_hours').select('*').eq('shop_id', shop.id),
      supabase.from('service_staff').select('*').eq('shop_id', shop.id),
      supabase.from('service_durations').select('*').eq('shop_id', shop.id),
      supabase.from('shop_breaks').select('*').eq('shop_id', shop.id),
    ]);
    setBreaks((br.error ? [] : (br.data as ShopBreak[])) ?? []);
    setStaffHours((sh.data as StaffHours[]) ?? []);
    setLinks((ln.data as ServiceStaff[]) ?? []);
    setDurs((du.error ? [] : (du.data as ServiceDuration[])) ?? []);
    const t = (st.data as Staff[]) ?? [];
    setTeam(t);
    setServices((sv.data as Service[]) ?? []);
    setHours((hr.data as WorkingHours[]) ?? []);
    // כמו ביומן קלאסי: מתחילים מהיומן של איש הצוות הראשון (אפשר לעבור ל"כולם")
    const act = t.filter((x) => x.active);
    setWho((w) => (w === null && act.length > 1 && !pickedAll.current ? act[0].id : w && t.some((x) => x.id === w) ? w : null));
  }, [shop]);

  const load = useCallback(async () => {
    if (!shop) return;
    setRefreshing(true);
    const { data, error } = await supabase
      .from('appointments').select('*')
      .eq('shop_id', shop.id).eq('status', 'booked')
      .gte('starts_at', from.toISOString()).lt('starts_at', to.toISOString())
      .order('starts_at');
    setRefreshing(false);
    if (error) return notify('שגיאה', friendlyError(error));
    const list = (data as Appointment[]) ?? [];
    setItems(list);
    const ids = list.map((a) => a.id);
    const [nt, wl, rq, dv] = await Promise.all([
      ids.length ? supabase.from('appointment_notes').select('appointment_id, note').in('appointment_id', ids) : Promise.resolve({ data: [] }),
      supabase.from('waitlist').select('id, customer_name, service_name, from_date, to_date, created_at')
        .eq('shop_id', shop.id).eq('status', 'waiting').gte('to_date', isoDate(new Date())).order('created_at'),
      supabase.from('reschedule_requests').select('*').eq('shop_id', shop.id).eq('status', 'pending').order('created_at'),
      supabase.from('device_requests').select('id, name, phone, created_at').eq('shop_id', shop.id).eq('status', 'pending').order('created_at'),
    ]);
    setDevices(dv.error ? [] : ((dv.data as { id: string; name: string; phone: string; created_at: string }[]) ?? []));
    setRequests(rq.error ? [] : ((rq.data as RescheduleRequest[]) ?? []));
    setNotes(Object.fromEntries(((nt.data as { appointment_id: string; note: string }[]) ?? []).map((n) => [n.appointment_id, n.note])));
    const waiting = (wl.data as WaitEntry[] | null) ?? [];
    setWaitCount(waiting.length);
    announceWaitlist(shop.id, waiting);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop, from.getTime(), to.getTime()]);

  useFocusEffect(useCallback(() => { loadSetup(); }, [loadSetup]));
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // בדיקה כל דקה: בקשות חדשות לשינוי תור / תורים חדשים
  useFocusEffect(useCallback(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]));
  // העוזר שינה משהו — מרעננים את היומן
  useEffect(() => onDataChanged(() => { loadSetup(); load(); }), [loadSetup, load]);

  // חיפוש לקוח: מספיקה אות אחת — מציגים את הלקוחות שמתאימים ואת התורים שלהם
  const search = useCallback(async (q: string) => {
    if (!shop || !q.trim()) return setFound(null);
    setFound(await searchBookings(shop.id, q));
  }, [shop]);

  useEffect(() => {
    setPicked(null);
    const t = setTimeout(() => search(query), 200);
    return () => clearTimeout(t);
  }, [query, search]);

  const today0 = startOfDay(new Date()).getTime();
  const upcoming = (found ?? [])
    .filter((a) => a.status === 'booked' && new Date(a.starts_at).getTime() >= today0 && (!picked || samePhone(a.customer_phone, picked.phone)))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const customers = found ? customersFrom(found, query) : [];
  const futureCount = (c: Customer) => (found ?? []).filter((a) => a.status === 'booked' && new Date(a.starts_at).getTime() >= today0 && samePhone(a.customer_phone, c.phone)).length;

  const activeTeam = team.filter((t) => t.active);
  const lanes = who ? team.filter((t) => t.id === who) : activeTeam.length ? activeTeam : team;
  // ימים לשמירה: תורים ישנים יותר לא מוצגים ביומן (הם נשארים בתיק הלקוח)
  const keepFrom = shop?.history_days == null ? 0 : today0 - shop.history_days * 86400000;
  const kept = keepFrom ? items.filter((a) => new Date(a.starts_at).getTime() >= keepFrom) : items;
  const shown = who ? kept.filter((a) => a.staff_id === who) : kept;

  // שעות הפעילות שמוצגות: של איש הצוות שנבחר, או איחוד של כל הצוות
  const effHours: WorkingHours[] = useMemo(
    () => [0, 1, 2, 3, 4, 5, 6].map((w) => ({
      shop_id: shop?.id ?? '', weekday: w,
      ...(who ? hoursForStaff(who, w, staffHours, hours) ?? mergeHours([]) : mergeHours(lanes.map((t) => hoursForStaff(t.id, w, staffHours, hours)))),
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [who, staffHours, hours, team, shop],
  );

  // ימים להצגה: בתצוגה שבועית מסתירים ימים סגורים שאין בהם תורים
  const days = useMemo(() => {
    const all = Array.from({ length: mode === 'week' ? 7 : 1 }, (_, i) => addDays(from, i));
    if (mode === 'day') return all;
    return all.filter((d) =>
      withHoliday(d, effHours.find((h) => h.weekday === d.getDay()), shop)?.is_open ||
      shown.some((a) => startOfDay(new Date(a.starts_at)).getTime() === d.getTime()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, from.getTime(), effHours, shown, shop]);

  // גודל משבצת: לפי הזמן של איש הצוות שנבחר (למשל בר — 20 דקות), אחרת רבע שעה
  const STEP = useMemo(
    () => (lanes.length === 1 ? staffStep(lanes[0].id, services, links, durs, activeTeam) : DEFAULT_STEP),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lanes.map((t) => t.id).join(), services, links, durs, team],
  );

  // טווח השעות: שעות הפעילות + תורים שחורגים מהן
  const [startMin, endMin] = useMemo(() => {
    const [a0, b0] = gridRange(effHours);
    let a = a0, b = b0;
    for (const x of shown) {
      a = Math.min(a, minutesOfDay(new Date(x.starts_at)));
      b = Math.max(b, minutesOfDay(new Date(x.ends_at)) || 24 * 60);
    }
    if (STEP === DEFAULT_STEP) return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
    // משבצות לפי הזמן של איש הצוות, מתחילות בשעת הפתיחה
    const start = a0 - Math.ceil((a0 - a) / STEP) * STEP;
    return [start, start + Math.ceil((b - start) / STEP) * STEP];
  }, [effHours, shown, STEP]);
  const rows = Array.from({ length: (endMin - startMin) / STEP }, (_, i) => startMin + i * STEP);

  const isOpenAt = (d: Date, m: number) => {
    const h = withHoliday(d, effHours.find((x) => x.weekday === d.getDay()), shop);
    return !!h?.is_open && m >= toMin(h.open_time) && m < toMin(h.close_time);
  };
  // יומי + "כולם": היום מתחלק לעמודה לכל איש צוות, עם השם שלו למעלה
  const split = !who && lanes.length > 1;
  const laneColor = (staffId: string | null) => LANE_COLORS[Math.max(0, lanes.findIndex((t) => t.id === staffId)) % LANE_COLORS.length];
  const laneOpenAt = (staffId: string, d: Date, m: number) => {
    const h = withHoliday(d, hoursForStaff(staffId, d.getDay(), staffHours, hours) ?? undefined, shop);
    return !!h?.is_open && m >= toMin(h.open_time) && m < toMin(h.close_time);
  };
  const dayMode = mode === 'day';
  const { width: screenW } = useWindowDimensions();
  const gridW = TIME_W + days.length * lanes.length * LANE_W + 8;
  // שבועי + "כולם": אם אין מספיק רוחב (טלפון) — גוללים הצידה. במחשב הכל נכנס
  const wide = split && !dayMode && gridW > screenW;

  const step = (n: number) => setAnchor(addDays(anchor, n * (mode === 'week' ? 7 : 1)));
  const last = addDays(from, mode === 'week' ? 6 : 0);
  // שם החודש מעל עמודת השעות (לועזי)
  const monthLabel = from.getMonth() === last.getMonth() ? monthName(from) : `${monthName(from)}–${monthName(last)}`;
  const isCurrent = mode === 'week'
    ? weekStart(new Date()).getTime() === from.getTime()
    : startOfDay(new Date()).getTime() === anchor.getTime();

  useEffect(() => {
    if (!pendingBook.current || !team.length) return;
    const c = pendingBook.current;
    pendingBook.current = null;
    setEditor({ start: nextQuarter(), staffId: who ?? lanes[0]?.id ?? null, customer: c });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, params.t]);

  const openNew = (start: Date, kind: 'booking' | 'block' = 'booking', staffId?: string) =>
    setEditor({ start, staffId: staffId ?? who ?? lanes[0]?.id ?? null, kind });

  if (!shop) return null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* כל הדף נגלל יחד — החיפוש, הסרגל והיומן — כך שהיומן תופס את כל המסך */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 140 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={found ? undefined : <RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
      {/* חיפוש + רשימת המתנה */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, marginBottom: 8 }}>
      <View style={styles.searchBar}>
        <Feather name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="חיפוש לקוח לפי שם"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Feather name="x-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
        <Pressable style={styles.waitBtn} onPress={() => setWaitOpen(true)}>
          <Feather name="bell" size={18} color={colors.text} />
          {waitCount > 0 ? (
            <View style={styles.waitCount}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{waitCount}</Text></View>
          ) : null}
        </Pressable>
      </View>

      {devices.map((r) => {
        const decide = async (approve: boolean) => {
          const { error } = await supabase.rpc('decide_device_login', { p_id: r.id, p_approve: approve });
          if (error) notify('שגיאה', friendlyError(error));
          load();
        };
        return (
          <View key={r.id} style={styles.request}>
            <Text style={styles.requestTitle}>📱 {r.name} ({r.phone}) נכנס/ת מטלפון חדש</Text>
            <Text style={styles.requestText}>לאשר רק אם הלקוח באמת ביקש — אחרי האישור הוא יראה את התורים שלו בטלפון החדש.</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable style={[styles.requestBtn, { backgroundColor: colors.success }]} onPress={() => decide(true)}><Text style={styles.requestBtnText}>אישור</Text></Pressable>
              <Pressable style={[styles.requestBtn, { backgroundColor: colors.danger }]} onPress={() => decide(false)}><Text style={styles.requestBtnText}>דחייה</Text></Pressable>
            </View>
          </View>
        );
      })}

      {requests.map((r) => {
        const o = new Date(r.old_starts_at), n = new Date(r.new_starts_at);
        const decide = async (approve: boolean) => {
          const { error } = await supabase.rpc('decide_reschedule', { p_id: r.id, p_approve: approve });
          if (error) notify('אי אפשר לאשר', friendlyError(error));
          load();
        };
        return (
          <View key={r.id} style={styles.request}>
            <Text style={styles.requestTitle}>🔔 {r.customer_name} רוצה לשנות תור בשעה הקרובה</Text>
            <Text style={styles.requestText}>{`${r.service_name} · ${fmtTime(o)} ← ${n.toDateString() === o.toDateString() ? '' : fmtDate(n) + ' '}${fmtTime(n)} · אצל ${r.new_staff_name}`}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable style={[styles.requestBtn, { backgroundColor: colors.success }]} onPress={() => decide(true)}><Text style={styles.requestBtnText}>אישור</Text></Pressable>
              <Pressable style={[styles.requestBtn, { backgroundColor: colors.danger }]} onPress={() => decide(false)}><Text style={styles.requestBtnText}>דחייה</Text></Pressable>
            </View>
          </View>
        );
      })}

      {found ? (
        <View style={{ padding: 16, gap: 10 }}>
          {picked ? (
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{picked.name.trim()[0] ?? '?'}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultName}>{picked.name}</Text>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>{picked.phone}</Text>
                </View>
                <Pressable onPress={() => setPicked(null)} hitSlop={10}><Feather name="x" size={20} color={colors.muted} /></Pressable>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <SmallBtn icon="plus" label="תור חדש" primary onPress={() => setEditor({ start: nextQuarter(), staffId: who ?? lanes[0]?.id ?? null, customer: { name: picked.name, phone: picked.phone } })} />
                <SmallBtn icon="phone" label="התקשר" onPress={() => Linking.openURL(`tel:${picked.phone}`)} />
                <SmallBtn icon="message-circle" label="וואטסאפ" onPress={() => Linking.openURL(`https://wa.me/${picked.phone.replace(/\D/g, '').replace(/^0/, '972')}`)} />
              </View>
            </Card>
          ) : (
            <>
              <Muted>{customers.length === 0 ? 'לא נמצאו לקוחות' : 'לקוחות'}</Muted>
              {customers.slice(0, 12).map((c) => {
                const n = futureCount(c);
                return (
                  <Pressable key={c.phone} onPress={() => setPicked(c)}>
                    <Card style={styles.resultRow}>
                      <View style={styles.avatar}><Text style={styles.avatarText}>{c.name.trim()[0] ?? '?'}</Text></View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.resultName}>{c.name}</Text>
                        <Text style={{ color: colors.accent, fontWeight: '600' }}>{c.phone}</Text>
                      </View>
                      {n > 0 ? <Text style={styles.badge}>{n === 1 ? 'תור אחד' : `${n} תורים`}</Text> : null}
                      <Feather name="chevron-left" size={20} color={colors.muted} />
                    </Card>
                  </Pressable>
                );
              })}
            </>
          )}

          <Muted style={{ marginTop: 6 }}>{upcoming.length === 0 ? 'אין תורים עתידיים' : 'תורים קרובים'}</Muted>
          {upcoming.slice(0, 50).map((a) => {
            const s = new Date(a.starts_at);
            return (
              <Pressable key={a.id} onPress={() => setEditor({ appt: a })}>
                <Card style={styles.resultRow}>
                  <View style={{ alignItems: 'center', minWidth: 64 }}>
                    <Text style={styles.resultTime}>{fmtTime(s)}</Text>
                    <Text style={styles.resultDate}>{`${DAY_LETTERS[s.getDay()]} ${fmtDate(s)}`}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.resultName}>{a.customer_name}</Text>
                    <Muted>{a.service_name}{team.length > 1 ? ` · ${a.staff_name}` : ''}</Muted>
                  </View>
                  <Feather name="edit-2" size={18} color={colors.muted} />
                </Card>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <>
          {/* סרגל ניווט */}
          <View style={styles.toolbar}>
            <View style={styles.segment}>
              <Seg label="שבועי" on={mode === 'week'} onPress={() => setMode('week')} />
              <Seg label="יומי" on={mode === 'day'} onPress={() => setMode('day')} />
            </View>
            <View style={styles.nav}>
              <IconBtn icon="chevron-right" onPress={() => step(-1)} />
              <Pressable onPress={() => setJump(true)} style={styles.jumpBtn}>
                <Feather name="calendar" size={16} color={colors.text} />
                <Text style={styles.jumpText}>קפוץ</Text>
              </Pressable>
              <IconBtn icon="arrow-down" onPress={() => setAnchor(startOfDay(new Date()))} dim={isCurrent} />
              <IconBtn icon="chevron-left" onPress={() => step(1)} />
            </View>
          </View>

          {team.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 8, alignItems: 'center' }}>
              <Chip label="כולם" selected={!who} onPress={() => { pickedAll.current = true; setWho(null); }} />
              {team.map((t) => <Chip key={t.id} label={t.name} selected={who === t.id} onPress={() => setWho(t.id)} />)}
            </ScrollView>
          )}

          {/* שבועי + "כולם": עמודה רחבה לכל איש צוות, גוללים הצידה */}
          <GridWrap width={wide ? gridW : 0}>
          {/* כותרות הימים (נשארות למעלה בגלילה) */}
          <View style={wide ? null : styles.sticky}>
          <View style={[styles.row, styles.headRow]}>
            <View style={{ width: TIME_W, alignItems: 'center', justifyContent: 'flex-end' }}>
              <Text style={styles.monthLabel} numberOfLines={2}>{monthLabel}</Text>
              <Text style={styles.yearLabel}>{from.getFullYear()}</Text>
            </View>
            {days.map((d) => {
              const today = d.getTime() === startOfDay(new Date()).getTime();
              return (
                <Pressable key={d.getTime()} style={styles.head} onPress={() => { setAnchor(d); setMode('day'); }}>
                  <Text style={[styles.headDay, today && styles.today]}>{DAY_LETTERS[d.getDay()]}</Text>
                  <Text style={[styles.headDate, today && styles.today]}>{d.getDate()}</Text>
                  {holidayOf(d) ? <Text style={styles.holiday} numberOfLines={2}>{holidayOf(d)!.name}</Text> : null}
                </Pressable>
              );
            })}
          </View>
          {split ? (
            <View style={[styles.row, styles.laneHeadRow]}>
              <View style={{ width: TIME_W }} />
              {days.map((d) => (
                <View key={d.getTime()} style={[styles.laneHeadDay, dayMode ? styles.dayColStrong : styles.daySepHead]}>
                  {lanes.map((t, i) => (
                    <View key={t.id} style={[styles.laneHead, i > 0 && styles.laneDivider, i > 0 && styles.laneDividerStrong]}>
                      <Text style={[styles.laneName, { color: LANE_COLORS[i % LANE_COLORS.length] }, !dayMode && { fontSize: 12 }]} numberOfLines={1}>{dayMode ? t.name : t.name.split(' ')[0]}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
          </View>

          <View style={{ paddingTop: 8 }}>
            <View style={styles.row}>
              {/* עמודת השעות */}
              <View style={{ width: TIME_W }}>
                {rows.map((m) => (
                  <View key={m} style={{ height: ROW_H, justifyContent: 'center' }}>
                    <Text style={[styles.hour, m % 60 !== 0 && styles.quarter]}>{fmtMin(m)}</Text>
                  </View>
                ))}
              </View>

              {days.map((d) => (
                <View key={d.getTime()} style={[styles.dayCol, dayMode && styles.dayColStrong, split && !dayMode && styles.daySep]}>
                  {/* משבצות ריקות: לחיצה = תור חדש. ב"כולם" — משבצת לכל איש צוות */}
                  {split ? rows.map((m) => (
                    <View key={m} style={styles.row}>
                      {lanes.map((t, i) => {
                        const open = laneOpenAt(t.id, d, m);
                        return (
                          <Pressable
                            key={t.id}
                            onPress={() => openNew(atMinute(d, m), 'booking', t.id)}
                            style={[styles.slot, { flex: 1 }, m % 60 === 0 && styles.slotHour, styles.slotStrong, m % 60 === 0 && styles.slotHourStrong,
                              i > 0 && styles.laneDivider, i > 0 && styles.laneDividerStrong, open ? styles.slotFree : styles.slotClosed]}
                          >
                            {open && dayMode ? <Text style={styles.plus}>+</Text> : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  )) : rows.map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => openNew(atMinute(d, m))}
                      style={[styles.slot, m % 60 === 0 && styles.slotHour, styles.slotStrong, m % 60 === 0 && styles.slotHourStrong, isOpenAt(d, m) ? styles.slotFree : styles.slotClosed]}
                    >
                      {isOpenAt(d, m) ? <Text style={styles.plus}>+</Text> : null}
                    </Pressable>
                  ))}

                  {/* הפסקות: בולטות בצבע, עם כוס קפה. לא חוסמות לחיצה — אפשר עדיין לקבוע תור ידנית */}
                  {lanes.flatMap((t, i) => breaksOn(d.getDay(), breaks, shop?.breaks_enabled, t.id)
                    // רק החלק של ההפסקה שבתוך שעות הפתיחה (הפסקה שמתחילה לפני הפתיחה — מוצגת מהפתיחה)
                    .map(([a, z]) => {
                      const open = (m: number) => (split ? laneOpenAt(t.id, d, m) : isOpenAt(d, m));
                      let oa = a;
                      while (oa < z && !open(oa)) oa += STEP;
                      let oz = z;
                      while (oz > oa && !open(oz - STEP)) oz -= STEP;
                      return [oa, oz, a, z] as const;
                    })
                    .filter(([oa, oz]) => oz > oa)
                    .map(([oa, oz, a, z]) => {
                      const bFrom = Math.max(oa, startMin);
                      const to = Math.min(oz, endMin);
                      if (to <= bFrom) return null;
                      const n = Math.max(1, lanes.length);
                      const height = ((to - bFrom) / STEP) * ROW_H - 2;
                      return (
                        <View key={`br-${t.id}-${a}`} pointerEvents="none"
                          style={[styles.breakBlock, { top: ((bFrom - startMin) / STEP) * ROW_H, height, right: `${(i / n) * 100}%`, width: `${100 / n}%` }]}>
                          <Text style={[styles.breakText, (mode === 'week' && n > 1) && { fontSize: 11 }]} numberOfLines={1}>
                            {height > 34 && !(mode === 'week' && n > 1) ? `☕ הפסקה ${fmtMin(a)} עד ${fmtMin(z)}` : '☕ הפסקה'}
                          </Text>
                        </View>
                      );
                    }))}

                  {/* התורים */}
                  {shown
                    .filter((a) => startOfDay(new Date(a.starts_at)).getTime() === d.getTime())
                    .map((a) => {
                      const s = new Date(a.starts_at);
                      const e = new Date(a.ends_at);
                      const top = ((minutesOfDay(s) - startMin) / STEP) * ROW_H;
                      const height = Math.max(((e.getTime() - s.getTime()) / 60000 / STEP) * ROW_H - 2, ROW_H - 2);
                      const lane = Math.max(0, lanes.findIndex((t) => t.id === a.staff_id));
                      const n = Math.max(1, lanes.length);
                      const block = a.kind === 'block';
                      return (
                        <Pressable
                          key={a.id}
                          onPress={() => setEditor({ appt: a })}
                          style={[
                            styles.appt,
                            block ? styles.block : styles.booking,
                            split && !block && { borderColor: laneColor(a.staff_id) },
                            { top, height, right: `${(lane / n) * 100}%`, width: `${100 / n}%` },
                          ]}
                        >
                          {notes[a.id] ? <View style={styles.noteBadge}><Text style={styles.noteBadgeText}>!</Text></View> : null}
                          <Text style={styles.apptTime} numberOfLines={1}>{mode === 'day' && n < 3 ? `${fmtTime(s)}–${fmtTime(e)}` : fmtTime(s)}</Text>
                          <Text style={[styles.apptName, mode === 'week' && n > 1 && { fontSize: 11 }, block && { color: colors.muted }]}>
                            {block ? `🔒 ${a.customer_name}` : a.customer_name}
                          </Text>
                          {!block && height > 70 ? <Text style={styles.apptSub} numberOfLines={1}>{a.service_name}</Text> : null}
                        </Pressable>
                      );
                    })}
                </View>
              ))}
            </View>
            <Muted style={{ textAlign: 'center', marginTop: 16, fontSize: 13 }}>
              לחיצה על משבצת ריקה = תור חדש או חסימה · לחיצה על תור = עריכה
            </Muted>
          </View>

          </GridWrap>
        </>
      )}
      </ScrollView>

      {/* כפתורי פעולה */}
      {!found ? (
        <View style={styles.fabs}>
          <Pressable style={[styles.fab, styles.fabLight]} onPress={() => openNew(nextQuarter(), 'block')}>
            <Feather name="lock" size={20} color={colors.text} />
          </Pressable>
        </View>
      ) : null}

      <MonthPicker visible={jump} value={anchor} onPick={(d) => setAnchor(d)} onClose={() => setJump(false)} />
      <WaitlistSheet
        visible={waitOpen}
        shopId={shop.id}
        onClose={() => { setWaitOpen(false); load(); }}
        onBook={(c, day) => { setWaitOpen(false); setEditor({ start: atMinute(day, 9 * 60), staffId: who ?? lanes[0]?.id ?? null, customer: c }); }}
      />
      {/* חלון קופץ: נכנסו לקוחות חדשים לרשימת ההמתנה */}
      <Modal visible={newWait.length > 0} transparent animationType="fade" onRequestClose={() => setNewWait([])}>
        <View style={styles.popWrap}>
          <View style={styles.pop}>
            <Text style={styles.popTitle}>🔔 {newWait.length === 1 ? 'לקוח חדש ברשימת ההמתנה' : `${newWait.length} לקוחות חדשים ברשימת ההמתנה`}</Text>
            {newWait.slice(0, 5).map((w) => (
              <Text key={w.id} style={styles.popLine}>{`${w.customer_name}${w.service_name ? ` · ${w.service_name}` : ''} · ${waitDates(w)}`}</Text>
            ))}
            {newWait.length > 5 ? <Muted>{`ועוד ${newWait.length - 5}…`}</Muted> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Pressable style={[styles.requestBtn, { backgroundColor: colors.primary }]} onPress={() => { setNewWait([]); setWaitOpen(true); }}>
                <Text style={styles.requestBtnText}>לרשימת ההמתנה</Text>
              </Pressable>
              <Pressable style={[styles.requestBtn, { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border }]} onPress={() => setNewWait([])}>
                <Text style={[styles.requestBtnText, { color: colors.text }]}>אחר כך</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <AppointmentEditor
        target={editor}
        shopId={shop.id}
        rules={shop}
        team={team}
        services={services}
        links={links}
        durs={durs}
        hours={hours}
        staffHours={staffHours}
        onClose={() => setEditor(null)}
        onSaved={() => { load(); if (found) search(query); }}
      />
    </View>
  );
}

// עוטף את היומן בגלילה הצידה כשהוא רחב מהמסך
function GridWrap({ width, children }: { width: number; children: ReactNode }) {
  if (!width) return <>{children}</>;
  return (
    <ScrollView horizontal>
      <View style={{ width }}>{children}</View>
    </ScrollView>
  );
}

function nextQuarter() {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil((d.getMinutes() + 1) / DEFAULT_STEP) * DEFAULT_STEP);
  return d;
}

function SmallBtn({ icon, label, onPress, primary }: { icon: 'plus' | 'phone' | 'message-circle'; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.smallBtn, primary && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      <Feather name={icon} size={16} color={primary ? colors.primaryText : colors.text} />
      <Text style={{ fontWeight: '700', color: primary ? colors.primaryText : colors.text }}>{label}</Text>
    </Pressable>
  );
}

function Seg({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.seg, on && styles.segOn]}>
      <Text style={[styles.segText, on && { color: colors.primaryText }]}>{label}</Text>
    </Pressable>
  );
}

function IconBtn({ icon, onPress, dim }: { icon: 'chevron-right' | 'chevron-left' | 'arrow-down'; onPress: () => void; dim?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.iconBtn, dim && { opacity: 0.35 }]} hitSlop={6}>
      <Feather name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  searchBar: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 46,
    backgroundColor: colors.card, borderRadius: 23, borderWidth: 1, borderColor: colors.border,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, textAlign: START, height: '100%', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  resultTime: { fontSize: 20, fontWeight: '800', color: colors.text },
  resultDate: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  resultName: { fontSize: 17, fontWeight: '700', color: colors.text },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingBottom: 8, gap: 8 },
  segment: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: colors.border },
  seg: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 9 },
  segOn: { backgroundColor: colors.primary },
  segText: { fontWeight: '700', color: colors.text },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navTitle: { fontSize: 16, fontWeight: '800', color: colors.text, minWidth: 96, textAlign: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row' },
  // באתר: כותרות הימים נדבקות לראש המסך כשגוללים
  sticky: Platform.OS === 'web' ? ({ position: 'sticky', top: 0, zIndex: 5, backgroundColor: colors.bg } as object) : {},
  headRow: { borderBottomWidth: 1, borderColor: colors.border, paddingBottom: 6, paddingHorizontal: 4 },
  head: { flex: 1, alignItems: 'center' },
  headDay: { fontSize: 13, fontWeight: '700', color: colors.muted },
  headDate: { fontSize: 18, fontWeight: '800', color: colors.text },
  holiday: { fontSize: 10, fontWeight: '700', color: colors.accent, textAlign: 'center', marginTop: 2 },
  today: { color: colors.accent },
  hour: { fontSize: 13, color: colors.text, fontWeight: '800', textAlign: 'center' },
  monthLabel: { fontSize: 12, fontWeight: '800', color: colors.accent, textAlign: 'center' },
  yearLabel: { fontSize: 11, fontWeight: '600', color: colors.muted },
  jumpBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  jumpText: { fontWeight: '700', color: colors.text },
  noteBadge: {
    position: 'absolute', top: 2, left: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.danger,
    alignItems: 'center', justifyContent: 'center', zIndex: 2,
  },
  noteBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900', lineHeight: 14 },
  waitBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 46, paddingHorizontal: 14, borderRadius: 23,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  request: { marginHorizontal: 16, marginBottom: 8, backgroundColor: '#FFF4D6', borderColor: '#E8C25A', borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  requestTitle: { fontSize: 15, fontWeight: '800', color: '#5C3D00', textAlign: START },
  requestText: { fontSize: 14, color: '#5C3D00', textAlign: START },
  requestBtn: { flex: 1, borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  requestBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  popWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  pop: { width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: 18, padding: 20, gap: 8 },
  popTitle: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: START },
  popLine: { fontSize: 15, color: colors.text, textAlign: START },
  waitCount: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  quarter: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  dayCol: { flex: 1, position: 'relative', borderRightWidth: 2.5, borderColor: '#5FA578' },
  slot: { height: ROW_H, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  slotHour: { borderTopWidth: 1.5, borderColor: '#FFFFFF' },
  slotFree: { backgroundColor: FREE },
  // יומי: קווים ברורים יותר
  slotStrong: { borderTopWidth: 1, borderColor: '#B9DCC3' },
  slotHourStrong: { borderTopWidth: 2, borderColor: '#7FB894' },
  dayColStrong: { borderRightWidth: 0 },
  laneDivider: { borderRightWidth: 1, borderRightColor: '#FFFFFF' },
  laneDividerStrong: { borderRightWidth: 1.5, borderRightColor: '#9CCAAA' },
  laneHeadRow: { paddingHorizontal: 4, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border },
  laneHeadDay: { flex: 1, flexDirection: 'row' },
  laneHead: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  laneName: { fontSize: 14, fontWeight: '800', color: colors.text },
  laneStrip: { flex: 1, height: 6, borderRadius: 3, marginHorizontal: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 16, paddingBottom: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legendText: { fontSize: 14, fontWeight: '700', color: colors.text },
  daySep: { borderRightWidth: 3, borderColor: '#5FA578' },
  daySepHead: { borderRightWidth: 3, borderColor: '#5FA578' },
  slotClosed: { backgroundColor: CLOSED },
  plus: { fontSize: 18, color: '#9CCFAB', fontWeight: '300' },
  appt: {
    position: 'absolute', borderRadius: 8, paddingHorizontal: 4, paddingVertical: 3, overflow: 'hidden', borderWidth: 1, gap: 1,
    marginHorizontal: 1,
  },
  booking: { backgroundColor: '#FFFFFF', borderColor: colors.accent, borderRightWidth: 4 },
  block: { backgroundColor: '#E4E4E4', borderColor: '#BDBDBD', borderStyle: 'dashed' },
  breakBlock: {
    position: 'absolute', marginHorizontal: 2, borderRadius: 8, paddingHorizontal: 6, justifyContent: 'center', overflow: 'hidden',
    backgroundColor: '#FFF1C9', borderWidth: 1, borderColor: '#F2B705', borderRightWidth: 4,
  },
  breakText: { fontSize: 13, fontWeight: '800', color: '#8A5A00', textAlign: START },
  apptTime: { fontSize: 10, fontWeight: '700', color: colors.muted, writingDirection: 'rtl' },
  apptName: { fontSize: 13, fontWeight: '800', color: colors.text },
  apptSub: { fontSize: 10, color: colors.muted },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent + '33', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontWeight: '800', color: colors.text },
  badge: { fontSize: 12, fontWeight: '700', color: colors.text, backgroundColor: FREE, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  smallBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 999,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  fabs: { position: 'absolute', bottom: 24, left: 20, gap: 12, alignItems: 'center' },
  fab: {
    width: 58, height: 58, borderRadius: 29, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  fabLight: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
}));
