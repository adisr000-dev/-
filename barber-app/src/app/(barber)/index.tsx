import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppointmentEditor, atMinute, type EditorTarget } from '../../components/AppointmentEditor';
import { Card, Chip, Muted } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { customersFrom, samePhone, searchBookings, type Customer } from '../../lib/customers';
import { notify } from '../../lib/dialog';
import {
  addDays, DAY_LETTERS, dayLabel, fmtDate, fmtMin, fmtTime, gridRange, hoursForStaff, mergeHours, minutesOfDay, monthName, startOfDay, toMin, weekStart,
} from '../../lib/slots';
import { friendlyError, supabase, type Appointment, type Service, type Staff, type StaffHours, type WorkingHours } from '../../lib/supabase';
import { colors } from '../../lib/theme';

const STEP = 15;
const ROW_H = 60; // גובה של רבע שעה — גדול וקריא, כמו ביומן
const FREE = '#E6F6EA'; // משבצת פנויה
const CLOSED = '#FBE6EC'; // מחוץ לשעות הפעילות
const TIME_W = 52;

export default function Calendar() {
  const { shop } = useAuth();
  const [mode, setMode] = useState<'week' | 'day'>('week');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [team, setTeam] = useState<Staff[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<WorkingHours[]>([]);
  const [staffHours, setStaffHours] = useState<StaffHours[]>([]);
  const [who, setWho] = useState<string | null>(null); // null = כולם
  const pickedAll = useRef(false);
  const [items, setItems] = useState<Appointment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Appointment[] | null>(null); // כל התורים של הלקוחות שמתאימים לחיפוש
  const [picked, setPicked] = useState<Customer | null>(null);

  const from = mode === 'week' ? weekStart(anchor) : anchor;
  const to = addDays(from, mode === 'week' ? 7 : 1);

  // הגדרות המספרה: צוות, שירותים, שעות
  const loadSetup = useCallback(async () => {
    if (!shop) return;
    const [st, sv, hr, sh] = await Promise.all([
      supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort').order('created_at'),
      supabase.from('services').select('*').eq('shop_id', shop.id).eq('active', true).order('created_at'),
      supabase.from('working_hours').select('*').eq('shop_id', shop.id),
      supabase.from('staff_hours').select('*').eq('shop_id', shop.id),
    ]);
    setStaffHours((sh.data as StaffHours[]) ?? []);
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
    setItems((data as Appointment[]) ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop, from.getTime(), to.getTime()]);

  useFocusEffect(useCallback(() => { loadSetup(); }, [loadSetup]));
  useFocusEffect(useCallback(() => { load(); }, [load]));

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
  const shown = who ? items.filter((a) => a.staff_id === who) : items;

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
      effHours.find((h) => h.weekday === d.getDay())?.is_open ||
      shown.some((a) => startOfDay(new Date(a.starts_at)).getTime() === d.getTime()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, from.getTime(), effHours, shown]);

  // טווח השעות: שעות הפעילות + תורים שחורגים מהן
  const [startMin, endMin] = useMemo(() => {
    let [a, b] = gridRange(effHours);
    for (const x of shown) {
      a = Math.min(a, minutesOfDay(new Date(x.starts_at)));
      b = Math.max(b, minutesOfDay(new Date(x.ends_at)) || 24 * 60);
    }
    return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
  }, [effHours, shown]);
  const rows = Array.from({ length: (endMin - startMin) / STEP }, (_, i) => startMin + i * STEP);

  const isOpenAt = (d: Date, m: number) => {
    const h = effHours.find((x) => x.weekday === d.getDay());
    return !!h?.is_open && m >= toMin(h.open_time) && m < toMin(h.close_time);
  };

  const step = (n: number) => setAnchor(addDays(anchor, n * (mode === 'week' ? 7 : 1)));
  const title =
    mode === 'day'
      ? `${dayLabel(anchor)} ${fmtDate(anchor)}`
      : from.getMonth() === addDays(from, 6).getMonth()
        ? `${from.getDate()}–${addDays(from, 6).getDate()} ${monthName(from)}`
        : `${from.getDate()} ${monthName(from)} – ${addDays(from, 6).getDate()} ${monthName(addDays(from, 6))}`;

  const openNew = (start: Date, kind: 'booking' | 'block' = 'booking') =>
    setEditor({ start, staffId: who ?? lanes[0]?.id ?? null, kind });

  if (!shop) return null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* חיפוש */}
      <View style={styles.searchBar}>
        <Feather name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="חיפוש לקוח — מקלידים כמה אותיות מהשם"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Feather name="x-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {found ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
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
        </ScrollView>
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
              <Pressable onPress={() => setAnchor(startOfDay(new Date()))}>
                <Text style={styles.navTitle}>{title}</Text>
              </Pressable>
              <IconBtn icon="chevron-left" onPress={() => step(1)} />
            </View>
          </View>

          {team.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 8, alignItems: 'center' }}>
              <Chip label="כולם" selected={!who} onPress={() => { pickedAll.current = true; setWho(null); }} />
              {team.map((t) => <Chip key={t.id} label={t.name} selected={who === t.id} onPress={() => setWho(t.id)} />)}
            </ScrollView>
          )}

          {/* כותרות הימים */}
          <View style={[styles.row, styles.headRow]}>
            <View style={{ width: TIME_W }} />
            {days.map((d) => {
              const today = d.getTime() === startOfDay(new Date()).getTime();
              return (
                <Pressable key={d.getTime()} style={styles.head} onPress={() => { setAnchor(d); setMode('day'); }}>
                  <Text style={[styles.headDay, today && styles.today]}>{DAY_LETTERS[d.getDay()]}</Text>
                  <Text style={[styles.headDate, today && styles.today]}>{d.getDate()}</Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            contentContainerStyle={{ paddingTop: 8, paddingBottom: 140 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
          >
            <View style={styles.row}>
              {/* עמודת השעות */}
              <View style={{ width: TIME_W }}>
                {rows.map((m) => (
                  <View key={m} style={{ height: ROW_H }}>
                    <Text style={[styles.hour, m % 60 !== 0 && styles.quarter]}>{fmtMin(m)}</Text>
                  </View>
                ))}
              </View>

              {days.map((d) => (
                <View key={d.getTime()} style={styles.dayCol}>
                  {/* משבצות ריקות: לחיצה = תור חדש */}
                  {rows.map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => openNew(atMinute(d, m))}
                      style={[styles.slot, m % 60 === 0 && styles.slotHour, isOpenAt(d, m) ? styles.slotFree : styles.slotClosed]}
                    >
                      {isOpenAt(d, m) ? <Text style={styles.plus}>+</Text> : null}
                    </Pressable>
                  ))}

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
                            { top, height, right: `${(lane / n) * 100}%`, width: `${100 / n}%` },
                          ]}
                        >
                          <Text style={styles.apptTime} numberOfLines={1}>{mode === 'day' && n < 3 ? `${fmtTime(s)}–${fmtTime(e)}` : fmtTime(s)}</Text>
                          <Text style={[styles.apptName, block && { color: colors.muted }]} numberOfLines={height > 90 ? 2 : 1}>
                            {block ? `🔒 ${a.customer_name}` : a.customer_name}
                          </Text>
                          {!block ? <Text style={styles.apptSub} numberOfLines={1}>{a.service_name}</Text> : null}
                        </Pressable>
                      );
                    })}
                </View>
              ))}
            </View>
            <Muted style={{ textAlign: 'center', marginTop: 16, fontSize: 13 }}>
              לחיצה על משבצת ריקה = תור חדש או חסימה · לחיצה על תור = עריכה
            </Muted>
          </ScrollView>

          {/* כפתורי פעולה */}
          <View style={styles.fabs}>
            <Pressable style={[styles.fab, styles.fabLight]} onPress={() => openNew(nextQuarter(), 'block')}>
              <Feather name="lock" size={20} color={colors.text} />
            </Pressable>
            <Pressable style={styles.fab} onPress={() => openNew(nextQuarter())}>
              <Feather name="plus" size={26} color={colors.primaryText} />
            </Pressable>
          </View>
        </>
      )}

      <AppointmentEditor
        target={editor}
        shopId={shop.id}
        team={team}
        services={services}
        hours={hours}
        staffHours={staffHours}
        onClose={() => setEditor(null)}
        onSaved={() => { load(); if (found) search(query); }}
      />
    </View>
  );
}

function nextQuarter() {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil((d.getMinutes() + 1) / STEP) * STEP);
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

function IconBtn({ icon, onPress }: { icon: 'chevron-right' | 'chevron-left'; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.iconBtn} hitSlop={6}>
      <Feather name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, marginBottom: 8, paddingHorizontal: 14, height: 46,
    backgroundColor: colors.card, borderRadius: 23, borderWidth: 1, borderColor: colors.border,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, textAlign: 'right', height: '100%', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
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
  headRow: { borderBottomWidth: 1, borderColor: colors.border, paddingBottom: 6, paddingHorizontal: 4 },
  head: { flex: 1, alignItems: 'center' },
  headDay: { fontSize: 13, fontWeight: '700', color: colors.muted },
  headDate: { fontSize: 18, fontWeight: '800', color: colors.text },
  today: { color: colors.accent },
  hour: { fontSize: 13, color: colors.text, fontWeight: '800', textAlign: 'center', marginTop: -8 },
  quarter: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  dayCol: { flex: 1, position: 'relative', borderRightWidth: 1.5, borderColor: '#FFFFFF' },
  slot: { height: ROW_H, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  slotHour: { borderTopWidth: 1.5, borderColor: '#FFFFFF' },
  slotFree: { backgroundColor: FREE },
  slotClosed: { backgroundColor: CLOSED },
  plus: { fontSize: 18, color: '#9CCFAB', fontWeight: '300' },
  appt: {
    position: 'absolute', borderRadius: 8, paddingHorizontal: 4, paddingVertical: 3, overflow: 'hidden', borderWidth: 1, gap: 1,
    marginHorizontal: 1,
  },
  booking: { backgroundColor: '#FFFFFF', borderColor: colors.accent, borderRightWidth: 4 },
  block: { backgroundColor: '#E4E4E4', borderColor: '#BDBDBD', borderStyle: 'dashed' },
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
});
