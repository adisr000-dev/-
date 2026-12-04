import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppointmentEditor, atMinute, type EditorTarget } from '../../components/AppointmentEditor';
import { Card, Chip, Muted } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { notify } from '../../lib/dialog';
import {
  addDays, DAY_LETTERS, dayLabel, fmtDate, fmtMin, fmtTime, gridRange, hoursForStaff, mergeHours, minutesOfDay, monthName, startOfDay, toMin, weekStart,
} from '../../lib/slots';
import { friendlyError, supabase, type Appointment, type Service, type Staff, type StaffHours, type WorkingHours } from '../../lib/supabase';
import { colors } from '../../lib/theme';

const STEP = 15;
const ROW_H = 26; // גובה של רבע שעה
const TIME_W = 46;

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
  const [results, setResults] = useState<Appointment[] | null>(null);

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

  // חיפוש לקוח: כל התורים העתידיים שלו
  const search = useCallback(async (q: string) => {
    const clean = q.replace(/[,()%*\\]/g, ' ').trim();
    if (!shop || clean.length < 2) return setResults(null);
    const { data } = await supabase
      .from('appointments').select('*')
      .eq('shop_id', shop.id).eq('status', 'booked').eq('kind', 'booking')
      .gte('starts_at', startOfDay(new Date()).toISOString())
      .or(`customer_name.ilike.%${clean}%,customer_phone.ilike.%${clean}%`)
      .order('starts_at').limit(50);
    setResults((data as Appointment[]) ?? []);
  }, [shop]);

  useEffect(() => {
    const t = setTimeout(() => search(query), 300);
    return () => clearTimeout(t);
  }, [query, search]);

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
          placeholder="חיפוש לקוח לפי שם או טלפון"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Feather name="x-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {results ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Muted>{results.length === 0 ? 'לא נמצאו תורים עתידיים' : `${results.length} תורים עתידיים`}</Muted>
          {results.map((a) => {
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
                    <Text style={{ color: colors.accent, fontWeight: '600' }}>{a.customer_phone}</Text>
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
                    {m % 60 === 0 ? <Text style={styles.hour}>{fmtMin(m)}</Text> : null}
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
                      style={[
                        styles.slot,
                        m % 60 === 0 && styles.slotHour,
                        !isOpenAt(d, m) && styles.slotClosed,
                      ]}
                    />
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
                          <Text style={styles.apptTime} numberOfLines={1}>{fmtTime(s)}</Text>
                          <Text style={[styles.apptName, block && { color: colors.muted }]} numberOfLines={height > 40 ? 2 : 1}>
                            {block ? `🔒 ${a.customer_name}` : a.customer_name}
                          </Text>
                          {!block && height > 56 ? <Text style={styles.apptSub} numberOfLines={1}>{a.service_name}</Text> : null}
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
        onSaved={() => { load(); if (results) search(query); }}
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
  hour: { fontSize: 11, color: colors.muted, fontWeight: '600', textAlign: 'center', marginTop: -6 },
  dayCol: { flex: 1, position: 'relative', borderRightWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  slot: { height: ROW_H, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border + '80', backgroundColor: colors.card },
  slotHour: { borderTopWidth: 1, borderColor: colors.border },
  slotClosed: { backgroundColor: colors.bg },
  appt: { position: 'absolute', borderRadius: 6, paddingHorizontal: 3, paddingVertical: 2, overflow: 'hidden', borderWidth: 1 },
  booking: { backgroundColor: colors.accent + '40', borderColor: colors.accent },
  block: { backgroundColor: '#E4E4E4', borderColor: '#BDBDBD', borderStyle: 'dashed' },
  apptTime: { fontSize: 10, fontWeight: '700', color: colors.muted },
  apptName: { fontSize: 12, fontWeight: '800', color: colors.text },
  apptSub: { fontSize: 10, color: colors.muted },
  fabs: { position: 'absolute', bottom: 24, left: 20, gap: 12, alignItems: 'center' },
  fab: {
    width: 58, height: 58, borderRadius: 29, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  fabLight: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
});
