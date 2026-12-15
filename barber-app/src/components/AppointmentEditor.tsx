import Feather from '@expo/vector-icons/Feather';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { findCustomers, type Customer } from '../lib/customers';
import { ask, notify } from '../lib/dialog';
import { holidayOf, withHoliday, type HolidayRules } from '../lib/holidays';
import {
  addDays, DAY_LETTERS, dayLabel, isoDate, durationFor, fmtDate, fmtMin, gridRange, hoursForStaff, staffForService, minutesOfDay, monthName, staffStep, startOfDay, toMin, weekStart,
} from '../lib/slots';
import { friendlyError, supabase, type Appointment, type Service, type ServiceDuration, type ServiceStaff, type Staff, type StaffHours, type WorkingHours } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { Button, Chip, Field, Muted, Toggle } from './ui';

export type EditorTarget =
  | { appt: Appointment }
  | { start: Date; staffId: string | null; kind?: 'booking' | 'block'; customer?: { name: string; phone: string } };

type Props = {
  target: EditorTarget | null;
  shopId: string;
  team: Staff[];
  services: Service[];
  links: ServiceStaff[]; // מי מבצע איזה שירות
  durs: ServiceDuration[]; // זמן אישי של איש צוות לשירות
  hours: WorkingHours[];
  staffHours: StaffHours[];
  onClose: () => void;
  onSaved: () => void;
  rules?: HolidayRules; // חגים וערבי חג
};

const BLOCK_LENGTHS = [15, 20, 30, 60];

// חלון לקביעה, עריכה, העברה וביטול של תור — ולחסימת שעות ("תור שמור")
export function AppointmentEditor({ target, shopId, team, services, links, durs, hours, staffHours, onClose, onSaved, rules }: Props) {
  const existing = target && 'appt' in target ? target.appt : null;
  const activeTeam = team.filter((t) => t.active || t.id === existing?.staff_id);

  const [kind, setKind] = useState<'booking' | 'block'>('booking');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string>('');
  const [day, setDay] = useState(startOfDay(new Date()));
  const [minute, setMinute] = useState<number | null>(null); // null = לא נבחרה שעה חדשה (בעריכה: נשאר בשעה המקורית)
  const [conflict, setConflict] = useState<Appointment | null>(null); // תור של מישהו אחר שנלחץ
  const [blockLen, setBlockLen] = useState(30);
  const [customLen, setCustomLen] = useState<string | null>(null); // זמן חסימה לפי בחירה (בדקות)
  const [apptLen, setApptLen] = useState(30); // משך התור — לפי השירות ואיש הצוות, ובעל המספרה יכול לשנות
  const lenKey = useRef(''); // שירות|איש צוות שהמשך שלהם כבר נקבע (בעריכה: של התור המקורי)
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [weekAppts, setWeekAppts] = useState<Appointment[]>([]);
  const [week, setWeek] = useState(() => weekStart(new Date())); // השבוע שמוצג בלוח הבחירה
  const [count, setCount] = useState(1); // כמה תורים ברצף (למשל אבא ושני ילדים)
  const [repeat, setRepeat] = useState(0); // תור קבוע: כל כמה שבועות (0 = לא)
  const [repeatCount, setRepeatCount] = useState(8); // כמה תורים קבועים לשמור
  const [memo, setMemo] = useState(''); // הערה פנימית — רק בעל המספרה רואה
  const [suggest, setSuggest] = useState<Customer[]>([]);
  const typed = useRef(false); // השם הוקלד ידנית (ולא נבחר מהרשימה)

  // ממלאים את הטופס כשנפתח
  useEffect(() => {
    if (!target) return;
    setError('');
    if ('appt' in target) {
      const existing = target.appt;
      const s = new Date(existing.starts_at);
      const e = new Date(existing.ends_at);
      setKind(existing.kind ?? 'booking');
      setName(existing.kind === 'block' ? '' : existing.customer_name);
      setNote(existing.kind === 'block' ? existing.customer_name : '');
      setPhone(existing.customer_phone ?? '');
      setServiceId(existing.service_id);
      setStaffId(existing.staff_id);
      setDay(startOfDay(s));
      setWeek(weekStart(s));
      setMinute(null); // בעריכה לא מסמנים כלום — התור המקורי צבוע בנפרד
      const len = Math.round((e.getTime() - s.getTime()) / 60000);
      setBlockLen(len);
      setCustomLen(BLOCK_LENGTHS.includes(len) ? null : String(len));
      setApptLen(Math.round((e.getTime() - s.getTime()) / 60000));
      lenKey.current = `${existing.service_id}|${existing.staff_id}`;
    } else {
      setKind(target.kind ?? 'booking');
      setName(target.customer?.name ?? ''); setPhone(target.customer?.phone ?? ''); setNote('');
      setServiceId(services[0]?.id ?? null);
      setStaffId(target.staffId ?? activeTeam[0]?.id ?? '');
      setDay(startOfDay(target.start));
      setWeek(weekStart(target.start));
      setMinute(minutesOfDay(target.start));
      setBlockLen(30);
      setCustomLen(null);
      lenKey.current = '';
    }
    typed.current = false;
    setSuggest([]);
    setConflict(null);
    setCount(1);
    setRepeat(0);
    setRepeatCount(8);
    setMemo('');
    if ('appt' in target) {
      const id = target.appt.id;
      supabase.from('appointment_notes').select('note').eq('appointment_id', id).maybeSingle()
        .then(({ data }) => setMemo((data as { note: string } | null)?.note ?? ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const service = services.find((s) => s.id === serviceId) ?? null;

  // השירותים שאיש הצוות שנבחר מבצע (למשל בר — בלי לייזר)
  const staffServices = useMemo(() => {
    if (!staffId || staffId === 'all') return services;
    const act = team.filter((t) => t.active || t.id === staffId);
    return services.filter((sv) => staffForService(sv.id, act, links).some((t) => t.id === staffId));
  }, [services, links, staffId, team]);
  // בתור קיים משאירים את השירות שלו ברשימה, גם אם הוא לא של איש הצוות
  const serviceChoices = existing?.service_id && !staffServices.some((sv) => sv.id === existing.service_id)
    ? [...services.filter((sv) => sv.id === existing.service_id), ...staffServices]
    : staffServices;

  // מחליפים איש צוות והשירות שנבחר לא שלו — עוברים לשירות הראשון שהוא כן מבצע
  useEffect(() => {
    if (!target || kind !== 'booking' || !staffServices.length) return;
    if (existing && staffId === existing.staff_id) return;
    if (!staffServices.some((sv) => sv.id === serviceId)) setServiceId(staffServices[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, staffServices, kind]);

  // כשמחליפים שירות או איש צוות — המשך מתעדכן לפי מה שהוגדר (ואפשר לשנות ידנית)
  useEffect(() => {
    if (!service) return;
    const key = `${service.id}|${staffId}`;
    if (key === lenKey.current) return;
    setApptLen(durationFor(service, staffId, durs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId, staffId, durs]);

  // השלמה אוטומטית: מקלידים כמה אותיות מהשם ומקבלים את הלקוחות הקיימים עם הטלפון שלהם
  useEffect(() => {
    if (!target || kind !== 'booking' || !typed.current || name.trim().length < 1) return setSuggest([]);
    let alive = true;
    const t = setTimeout(async () => {
      const list = await findCustomers(shopId, name);
      if (alive) setSuggest(list.filter((c) => !(c.name === name.trim() && c.phone === phone.trim())).slice(0, 8));
    }, 250);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, kind, shopId, target]);

  function pickCustomer(c: Customer) {
    typed.current = false;
    setName(c.name);
    setPhone(c.phone);
    setSuggest([]);
  }

  // התורים של כל השבוע אצל איש הצוות שנבחר — כדי להראות מה תפוס ומה פנוי
  useEffect(() => {
    if (!target || !staffId) return setWeekAppts([]);
    let alive = true;
    let q = supabase.from('appointments').select('*')
      .eq('shop_id', shopId).eq('status', 'booked')
      .lt('starts_at', addDays(week, 7).toISOString()).gt('ends_at', week.toISOString());
    if (staffId !== 'all') q = q.eq('staff_id', staffId);
    q.then(({ data }) => {
      if (alive) setWeekAppts(((data as Appointment[]) ?? []).filter((a) => a.id !== existing?.id));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, staffId, week.getTime(), shopId]);

  const isNewBooking = !existing && kind === 'booking';
  const dur = kind === 'booking' ? apptLen : blockLen;
  const totalDur = dur * (isNewBooking ? count : 1);
  // מצב כל משבצת: תפוסה (ומי קבע), אין מספיק זמן עד התור הבא, או פנויה
  const slotState = (d: Date, m: number): { taken?: Appointment; tight?: boolean } => {
    const s = d.getTime() + m * 60000;
    const e = s + totalDur * 60000;
    const taken = weekAppts.find((a) => new Date(a.starts_at).getTime() <= s && new Date(a.ends_at).getTime() > s);
    if (taken) return { taken };
    const tight = weekAppts.some((a) => new Date(a.starts_at).getTime() < e && new Date(a.ends_at).getTime() > s);
    return { tight };
  };

  // התור המקורי (בעריכה): צובעים אותו כדי שתמיד יהיה ברור איפה הוא היה
  const orig = existing
    ? {
        day: startOfDay(new Date(existing.starts_at)).getTime(),
        min: minutesOfDay(new Date(existing.starts_at)),
        len: Math.round((new Date(existing.ends_at).getTime() - new Date(existing.starts_at).getTime()) / 60000),
        staff: existing.staff_id,
      }
    : null;
  const isOrig = (d: Date, m: number) =>
    !!orig && orig.day === d.getTime() && orig.staff === staffId && m >= orig.min && m < orig.min + orig.len;
  const startMin = minute ?? (orig && orig.day === day.getTime() ? orig.min : null);

  // שעות הפעילות לכל יום בשבוע (של איש הצוות שנבחר, או של המספרה)
  const hoursOf = (wd: number) =>
    staffId && staffId !== 'all' ? hoursForStaff(staffId, wd, staffHours, hours) : hours.find((x) => x.weekday === wd);
  const openAt = (d: Date, m: number) => {
    const h = withHoliday(d, hoursOf(d.getDay()), rules);
    return !!h?.is_open && m >= toMin(h.open_time) && m < toMin(h.close_time);
  };
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  // גודל משבצת: לפי הזמן של איש הצוות (למשל בר — 20 דקות), אחרת רבע שעה
  const gridStep = staffId && staffId !== 'all'
    ? staffStep(staffId, services, links, durs, team.filter((t) => t.active))
    : 15;

  // שורות הלוח: כל משבצת בטווח השעות של השבוע (כולל השעה של התור, גם אם היא מחוץ לשעות)
  const times = useMemo(() => {
    const [from, to] = gridRange([0, 1, 2, 3, 4, 5, 6].map((wd) => ({ shop_id: '', weekday: wd, ...(hoursOf(wd) ?? { is_open: false, open_time: '09:00', close_time: '19:00' }) })));
    const list: number[] = [];
    for (let m = from; m < to; m += gridStep) list.push(m);
    if (orig && weekDays.some((d) => d.getTime() === orig.day) && !list.includes(orig.min)) list.push(orig.min);
    if (startMin !== null && !list.includes(startMin)) list.push(startMin);
    return list.sort((a, b) => a - b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hours, staffHours, staffId, week.getTime(), startMin, gridStep]);

  // בונה את השורות לשמירה. מחזיר הודעת שגיאה אם חסר משהו
  function buildRows(starts: Date, sid?: string) {
    let length = blockLen;
    if (kind === 'block' && customLen !== null && !(Number(customLen) >= 5 && Number(customLen) <= 720)) return 'זמן החסימה: בין 5 ל-720 דקות.';
    if (kind === 'booking') {
      if (name.trim().length < 2) return 'נא למלא שם לקוח.';
      if (!/^[0-9+\- ]{9,15}$/.test(phone.trim())) return 'נא למלא מספר טלפון תקין.';
      if (!service && !existing) return 'נא לבחור שירות.';
      length = apptLen;
    }

    const staffIds = sid ? [sid] : staffId === 'all' ? activeTeam.map((t) => t.id) : [staffId];
    // כמה תורים ברצף: אותו איש צוות, אחד אחרי השני
    const n = isNewBooking ? count : 1;
    return staffIds.flatMap((sid) => Array.from({ length: n }, (_, k) => {
      const st = new Date(starts.getTime() + k * length * 60000);
      return { st, en: new Date(st.getTime() + length * 60000), sid };
    })).map(({ st, en, sid }) => ({
      shop_id: shopId,
      staff_id: sid,
      staff_name: team.find((t) => t.id === sid)?.name ?? '',
      kind,
      service_id: kind === 'booking' ? (service?.id ?? existing?.service_id ?? null) : null,
      service_name: kind === 'booking' ? (service?.name ?? existing?.service_name ?? '') : 'חסימה',
      customer_name: kind === 'booking' ? name.trim() : (note.trim().length >= 2 ? note.trim() : 'שמור'),
      customer_phone: kind === 'booking' ? phone.trim() : '',
      starts_at: st.toISOString(),
      ends_at: en.toISOString(),
    }));
  }

  // כותב את התור (עדכון או חדש). מחזיר שגיאה או null
  async function write(starts: Date, sid?: string): Promise<string | null> {
    const rows = buildRows(starts, sid);
    if (typeof rows === 'string') return rows;
    const res = existing
      ? await supabase.from('appointments').update(rows[0]).eq('id', existing.id).select('id')
      : await supabase.from('appointments').insert(rows).select('id');
    if (res.error) return friendlyError(res.error);
    // הערה פנימית
    if (kind === 'booking') {
      const ids = ((res.data as { id: string }[]) ?? []).map((r) => r.id);
      if (memo.trim()) {
        await supabase.from('appointment_notes').upsert(ids.map((appointment_id) => ({ appointment_id, shop_id: shopId, note: memo.trim(), updated_at: new Date().toISOString() })));
      } else if (existing) {
        await supabase.from('appointment_notes').delete().eq('appointment_id', existing.id);
      }
    }
    return null;
  }

  async function save() {
    setError('');
    if (startMin === null) return setError('נא לבחור שעה.');
    if (isNewBooking && repeat) return saveSeries(startMin);
    setSaving(true);
    const err = await write(atMinute(day, startMin));
    setSaving(false);
    if (err) return setError(err);
    onSaved();
    onClose();
  }

  // תור קבוע: כמה תורים באותו יום ושעה, כל כמה שבועות
  async function saveSeries(m: number) {
    if (name.trim().length < 2) return setError('נא למלא שם לקוח.');
    if (phone.replace(/\D/g, '').length < 9) return setError('לתור קבוע צריך מספר טלפון.');
    if (!serviceId) return setError('נא לבחור שירות.');
    if (!staffId || staffId === 'all') return setError('נא לבחור איש צוות.');
    setSaving(true);
    const { data, error } = await supabase.rpc('create_series', {
      p_shop_id: shopId, p_service_id: serviceId, p_staff_id: staffId,
      p_customer_name: name.trim(), p_customer_phone: phone.trim(),
      p_first: isoDate(day), p_time: fmtMin(m), p_every_weeks: repeat, p_count: repeatCount,
    });
    setSaving(false);
    if (error) return setError(friendlyError(error));
    const r = data as { created: number; skipped: string[] };
    notify(`נקבעו ${r.created} תורים קבועים ✓`, r.skipped.length ? `לא נקבעו (השעה תפוסה): ${r.skipped.join(', ')}` : undefined);
    onSaved();
    onClose();
  }

  async function cancelSeries() {
    if (!existing?.series_id) return;
    if (!(await ask('ביטול תור קבוע', `לבטל את כל התורים הקבועים העתידיים של ${existing.customer_name}?`, 'ביטול כולם'))) return;
    setSaving(true);
    const { data, error } = await supabase.rpc('cancel_series', { p_series_id: existing.series_id });
    setSaving(false);
    if (error) return setError(friendlyError(error));
    notify(`בוטלו ${data ?? 0} תורים`);
    onSaved();
    onClose();
  }

  // לחיצה על תור של מישהו אחר: לבטל אותו ולקבוע כאן
  async function takeOver(b: Appointment) {
    setConflict(null);
    setSaving(true);
    const undo = b.kind === 'block'
      ? await supabase.from('appointments').delete().eq('id', b.id)
      : await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', b.id);
    if (undo.error) { setSaving(false); return setError(friendlyError(undo.error)); }
    const err = await write(new Date(b.starts_at), b.staff_id);
    if (err) {
      // מחזירים את התור שבוטל
      if (b.kind === 'block') { const { id: _id, ...rest } = b; await supabase.from('appointments').insert(rest); }
      else await supabase.from('appointments').update({ status: 'booked' }).eq('id', b.id);
      setSaving(false);
      return setError(err);
    }
    setSaving(false);
    onSaved();
    onClose();
  }

  // החלפה בין התור שעורכים לבין תור של לקוח אחר
  async function swap(b: Appointment) {
    if (!existing || !orig) return;
    setConflict(null);
    setSaving(true);
    const bLen = new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime();
    const aStart = new Date(existing.starts_at);
    const fail = async (msg: string) => {
      // מחזירים הכול למצב הקודם
      await supabase.from('appointments').update({ staff_id: existing.staff_id, staff_name: existing.staff_name, starts_at: existing.starts_at, ends_at: existing.ends_at }).eq('id', existing.id);
      await supabase.from('appointments').update({ status: 'booked', staff_id: b.staff_id, staff_name: b.staff_name, starts_at: b.starts_at, ends_at: b.ends_at }).eq('id', b.id);
      setSaving(false);
      setError('אי אפשר להחליף: ' + msg);
    };
    // 1. משחררים זמנית את התור של הלקוח השני  2. מעבירים את התור שלנו לשעה שלו  3. מעבירים אותו לשעה שלנו
    const r1 = await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', b.id);
    if (r1.error) { setSaving(false); return setError(friendlyError(r1.error)); }
    const err = await write(new Date(b.starts_at), b.staff_id);
    if (err) return fail(err);
    const r3 = await supabase.from('appointments').update({
      status: 'booked', staff_id: existing.staff_id, staff_name: existing.staff_name,
      starts_at: aStart.toISOString(), ends_at: new Date(aStart.getTime() + bLen).toISOString(),
    }).eq('id', b.id);
    if (r3.error) return fail(friendlyError(r3.error));
    setSaving(false);
    onSaved();
    onClose();
  }

  async function remove() {
    if (!existing) return;
    const isBlock = existing.kind === 'block';
    const ok = await ask(
      isBlock ? 'שחרור חסימה' : 'ביטול תור',
      isBlock ? 'לפתוח מחדש את השעות האלה לקביעת תורים?' : `לבטל את התור של ${existing.customer_name}?`,
      isBlock ? 'כן, לפתוח' : 'כן, לבטל',
    );
    if (!ok) return;
    const { error: e } = isBlock
      ? await supabase.from('appointments').delete().eq('id', existing.id)
      : await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', existing.id);
    if (e) return setError(friendlyError(e));
    onSaved();
    onClose();
  }

  const waPhone = phone.replace(/\D/g, '').replace(/^0/, '972');

  return (
    <Modal visible={!!target} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} transparent={false}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title}>
            {existing ? (existing.kind === 'block' ? 'חסימה' : 'עריכת תור') : kind === 'block' ? 'חסימת שעות' : 'תור חדש'}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
            <Feather name="x" size={24} color={colors.text} />
          </Pressable>
        </View>
        {/* מתי התור נקבע (תאריך ושעה) */}
        {existing?.kind === 'booking' && existing.created_at ? (() => {
          const c = new Date(existing.created_at);
          return <Muted style={{ textAlign: 'center', marginTop: -6, marginBottom: 6 }}>{`נקבע ב-${fmtDate(c)} ${c.getFullYear()} בשעה ${fmtMin(minutesOfDay(c))}`}</Muted>;
        })() : null}

        {/* כפתור השמירה קבוע למעלה — לא צריך לגלול עד הסוף */}
        <View style={styles.saveBar}>
          {/* חסימה קיימת: שחרור בלחיצה אחת, למעלה */}
          {existing?.kind === 'block' ? (
            <Button title="🔓 שחרור החסימה" variant="danger" onPress={remove} />
          ) : null}
          {error ? <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 15, textAlign: 'center' }}>{error}</Text> : null}
          <Text style={styles.chosen}>
            {minute !== null ? `נבחר: ${dayLabel(day)} ${fmtDate(day)} בשעה ${fmtMin(minute)}` : existing ? 'השעה לא משתנה (או בחרו שעה אחרת)' : 'בחרו שעה בלוח למטה'}
          </Text>
          {/* תור קיים: שמירה וביטול זה לצד זה, למעלה — רואים מיד בלי לגלול */}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button
                title={existing ? 'שמירת שינויים' : kind === 'block' ? 'חסימת השעות' : repeat ? `קביעת ${repeatCount} תורים קבועים` : count > 1 ? `קביעת ${count} תורים` : 'קביעת התור'}
                onPress={save}
                loading={saving}
              />
            </View>
            {existing && existing.kind !== 'block' ? (
              <View style={{ flex: 1 }}>
                <Button title="ביטול התור" variant="danger" onPress={remove} />
              </View>
            ) : null}
          </View>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {!existing && (
            <View style={styles.segment}>
              <Seg label="תור ללקוח" on={kind === 'booking'} onPress={() => setKind('booking')} />
              <Seg label="חסימה / תור שמור" on={kind === 'block'} onPress={() => { setKind('block'); }} />
            </View>
          )}

          {kind === 'booking' ? (
            <>
              <View style={{ gap: 0 }}>
                <Field
                  label="שם הלקוח"
                  value={name}
                  placeholder="מקלידים כמה אותיות…"
                  onChangeText={(t) => { typed.current = true; setName(t); }}
                />
                {suggest.length > 0 && (
                  <View style={styles.suggest}>
                    {suggest.map((c, i) => (
                      <Pressable key={c.phone} onPress={() => pickCustomer(c)} style={[styles.suggestRow, i > 0 && styles.suggestLine]}>
                        <Feather name="user" size={16} color={colors.muted} />
                        <Text style={styles.suggestName} numberOfLines={1}><Highlight text={c.name} q={name.trim()} /></Text>
                        <Text style={styles.suggestPhone}>{c.phone}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
              <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
              {existing && phone ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Small icon="phone" label="התקשר" onPress={() => Linking.openURL(`tel:${phone}`)} />
                  <Small icon="message-circle" label="וואטסאפ" onPress={() => Linking.openURL(`https://wa.me/${waPhone}`)} />
                </View>
              ) : null}
              <Label>שירות</Label>
              <Wrap>
                {serviceChoices.map((s) => (
                  <Chip key={s.id} label={`${s.name} · ${durationFor(s, staffId, durs)} ד׳`} selected={serviceId === s.id} onPress={() => setServiceId(s.id)} />
                ))}
              </Wrap>
              <View style={styles.countRow}>
                <Text style={styles.label}>משך התור</Text>
                <Stepper value={apptLen} onChange={setApptLen} min={5} max={240} step={5} format={(n) => `${n} דק׳`} />
              </View>
              {!existing && !repeat && (
                <View style={styles.countRow}>
                  <Text style={styles.label}>כמה תורים?</Text>
                  <Stepper value={count} onChange={setCount} />
                </View>
              )}
              {!existing && (
                <View style={styles.countRow}>
                  <Text style={styles.label}>תור קבוע</Text>
                  <Toggle value={!!repeat} onValueChange={(v) => { setRepeat(v ? 1 : 0); if (v) setCount(1); }} />
                </View>
              )}
              {!existing && repeat ? (
                <>
                  <Wrap>
                    {[1, 2, 3, 4].map((n) => (
                      <Chip key={n} label={n === 1 ? 'כל שבוע' : n === 2 ? 'כל שבועיים' : `כל ${n} שבועות`} selected={repeat === n} onPress={() => setRepeat(n)} />
                    ))}
                  </Wrap>
                  <View style={styles.countRow}>
                    <Text style={styles.label}>כמה תורים לשמור?</Text>
                    <Stepper value={repeatCount} onChange={setRepeatCount} min={2} max={52} />
                  </View>
                  <Muted>בוחרים למטה את היום והשעה של התור הראשון. אם שעה מסוימת כבר תפוסה — היא תדולג.</Muted>
                </>
              ) : null}
              <Field
                label="הערה פנימית (רק אתה רואה)"
                value={memo}
                onChangeText={setMemo}
                placeholder="למשל: אלרגי לג׳ל, מעדיף מספר 2 בצדדים"
                multiline
                style={{ minHeight: 70, textAlignVertical: 'top' }}
              />
            </>
          ) : (
            <>
              <Field label="הערה (לא חובה)" placeholder="למשל: הפסקה, שמור לחבר" value={note} onChangeText={setNote} />
              <Label>לכמה זמן?</Label>
              <Wrap>
                {BLOCK_LENGTHS.map((m) => (
                  <Chip key={m} label={m === 30 ? 'חצי שעה' : m === 60 ? 'שעה' : `${m} דק׳`} selected={customLen === null && blockLen === m} onPress={() => { setCustomLen(null); setBlockLen(m); }} />
                ))}
                <Chip label="זמן אחר" selected={customLen !== null} onPress={() => setCustomLen(customLen ?? String(blockLen))} />
              </Wrap>
              {customLen !== null ? (
                <Field
                  label="כמה דקות? (למשל 45, 90, 180)"
                  value={customLen}
                  keyboardType="number-pad"
                  onChangeText={(t) => {
                    const v = t.replace(/\D/g, '').slice(0, 4);
                    setCustomLen(v);
                    const n = Number(v);
                    if (n >= 5 && n <= 720) setBlockLen(n);
                  }}
                />
              ) : null}
            </>
          )}

          {activeTeam.length > 1 && (
            <>
              <Label>אצל מי?</Label>
              <Wrap>
                {kind === 'block' && !existing && (
                  <Chip label="כל הצוות" selected={staffId === 'all'} onPress={() => setStaffId('all')} />
                )}
                {activeTeam.map((t) => (
                  <Chip key={t.id} label={t.name} selected={staffId === t.id} onPress={() => setStaffId(t.id)} />
                ))}
              </Wrap>
            </>
          )}

          <Label>{isNewBooking && count > 1 ? `מתי? (${count} תורים ברצף)` : 'מתי?'}</Label>
          <View style={styles.weekNav}>
            <Pressable onPress={() => setWeek(addDays(week, -7))} style={styles.navBtn} hitSlop={6}>
              <Feather name="chevron-right" size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.weekTitle}>
              {week.getMonth() === addDays(week, 6).getMonth()
                ? `${week.getDate()}–${addDays(week, 6).getDate()} ${monthName(week)}`
                : `${fmtDate(week)} – ${fmtDate(addDays(week, 6))}`}
            </Text>
            <Pressable onPress={() => setWeek(addDays(week, 7))} style={styles.navBtn} hitSlop={6}>
              <Feather name="chevron-left" size={20} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.legend}>
            <View style={[styles.dot, { backgroundColor: FREE }]} /><Text style={styles.legendText}>פנוי</Text>
            <View style={[styles.dot, { backgroundColor: TAKEN }]} /><Text style={styles.legendText}>תפוס</Text>
            {existing ? <><View style={[styles.dot, { backgroundColor: ORIG }]} /><Text style={styles.legendText}>מקורי</Text></> : null}
            <View style={[styles.dot, { backgroundColor: colors.primary }]} /><Text style={styles.legendText}>נבחר</Text>
          </View>
          {staffId !== 'all' ? <Muted style={{ fontSize: 13, marginTop: -8 }}>אפשר ללחוץ גם על שעה תפוסה — להחלפה או לביטול התור שם.</Muted> : null}

          <View style={styles.grid}>
            <View style={styles.gridRow}>
              <View style={styles.gridTime} />
              {weekDays.map((d) => {
                const isToday = d.getTime() === startOfDay(new Date()).getTime();
                const sel = d.getTime() === day.getTime() && minute !== null;
                return (
                  <View key={d.getTime()} style={styles.gridHead}>
                    <Text style={[styles.gridHeadDay, isToday && { color: colors.accent }, sel && { color: colors.text }]}>{DAY_LETTERS[d.getDay()]}</Text>
                    <Text style={[styles.gridHeadDate, isToday && { color: colors.accent }]}>{d.getDate()}</Text>
                    {holidayOf(d) ? <Text style={styles.holiday} numberOfLines={2}>{holidayOf(d)!.name}</Text> : null}
                  </View>
                );
              })}
            </View>
            {times.map((m) => (
              <View key={m} style={styles.gridRow}>
                <View style={styles.gridTime}>
                  <Text style={[styles.gridTimeText, m % 60 === 0 && { color: colors.text, fontWeight: '800' }]}>{fmtMin(m)}</Text>
                </View>
                {weekDays.map((d) => {
                  const { taken, tight } = slotState(d, m);
                  const on = minute !== null && m === minute && d.getTime() === day.getTime();
                  const mine = isOrig(d, m);
                  const open = openAt(d, m);
                  const block = taken?.kind === 'block';
                  const canTake = !!taken && staffId !== 'all';
                  const past = d.getTime() + m * 60000 < Date.now() - 15 * 60000;
                  const closed = (!open || past) && !taken && !mine && !on;
                  return (
                    <Pressable
                      key={d.getTime()}
                      disabled={closed || (!on && !canTake && !!tight)}
                      onPress={() => {
                        if (taken && !on) return canTake && setConflict(taken);
                        setDay(d);
                        setMinute(mine && m === orig!.min ? null : m);
                      }}
                      style={[
                        styles.gridCell,
                        closed ? styles.cellClosed : taken ? styles.timeTaken : tight ? styles.timeTight : styles.timeFree,
                        mine && styles.timeOrig,
                        on && styles.timeOn,
                      ]}
                    >
                      <Text
                        style={[styles.cellText, on && { color: colors.primaryText }, mine && !on && { color: colors.text, fontWeight: '800' }]}
                        numberOfLines={2}
                      >
                        {closed
                          ? ''
                          : on
                          ? '✓'
                          : mine
                          ? (m === orig!.min ? 'מקורי' : '')
                          : taken
                          ? `${block ? '🔒' : ''}${taken.customer_name}`
                          : tight ? '' : 'פנוי'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
          {existing?.series_id ? (
            <Button title="ביטול כל התורים הקבועים של הלקוח" variant="outline" onPress={cancelSeries} />
          ) : null}
          {existing && existing.kind !== 'block' && (
            <Muted style={{ textAlign: 'center' }}>
              {`נקבע ל${dayLabel(new Date(existing.starts_at))} ${fmtDate(new Date(existing.starts_at))} ${fmtMin(minutesOfDay(new Date(existing.starts_at)))} · ${existing.service_name}`}
            </Muted>
          )}
        </ScrollView>

        {conflict && (
          <Pressable style={styles.overlay} onPress={() => setConflict(null)}>
            <Pressable style={styles.dialog} onPress={() => {}}>
              <Text style={styles.dialogTitle}>
                {conflict.kind === 'block' ? 'השעה הזו חסומה' : `השעה תפוסה — ${conflict.customer_name}`}
              </Text>
              <Muted>
                {`${fmtMin(minutesOfDay(new Date(conflict.starts_at)))}–${fmtMin(minutesOfDay(new Date(conflict.ends_at)))}${conflict.kind === 'block' ? '' : ' · ' + conflict.service_name}`}
              </Muted>
              {existing && existing.kind === 'booking' && conflict.kind === 'booking' && (
                <Button
                  title="🔁 להחליף בין התורים"
                  onPress={() => swap(conflict)}
                />
              )}
              {existing && existing.kind === 'booking' && conflict.kind === 'booking' && (
                <Muted style={{ fontSize: 13, textAlign: 'center' }}>
                  {`${name || existing.customer_name} יעבור ל-${fmtMin(minutesOfDay(new Date(conflict.starts_at)))}, ו${conflict.customer_name} יעבור ל-${fmtMin(orig!.min)}${conflict.staff_id !== existing.staff_id ? ` (אצל ${existing.staff_name})` : ''}${orig!.day !== startOfDay(new Date(conflict.starts_at)).getTime() ? ` ב${dayLabel(new Date(existing.starts_at))} ${fmtDate(new Date(existing.starts_at))}` : ''}`}
                </Muted>
              )}
              <Button
                title={conflict.kind === 'block' ? 'להסיר את החסימה ולקבוע כאן' : `לבטל את התור של ${conflict.customer_name} ולקבוע כאן`}
                variant="danger"
                onPress={() => takeOver(conflict)}
              />
              <Button title="חזרה" variant="outline" onPress={() => setConflict(null)} />
            </Pressable>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

// מדגיש את האותיות שהוקלדו בתוך השם (כמו "**עדי** כהן")
function Highlight({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <Text style={{ fontWeight: '900', color: colors.accent }}>{text.slice(i, i + q.length)}</Text>
      {text.slice(i + q.length)}
    </>
  );
}

// פלוס / מינוס
export function Stepper({ value, onChange, min = 1, max = 6, step = 1, format }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; format?: (n: number) => string }) {
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => onChange(Math.min(max, value + step))} disabled={value >= max} style={[styles.stepBtn, value >= max && { opacity: 0.3 }]} hitSlop={6}>
        <Feather name="plus" size={20} color={colors.text} />
      </Pressable>
      <Text style={[styles.stepValue, format && { minWidth: 70, fontSize: 18 }]}>{format ? format(value) : value}</Text>
      <Pressable onPress={() => onChange(Math.max(min, value - step))} disabled={value <= min} style={[styles.stepBtn, value <= min && { opacity: 0.3 }]} hitSlop={6}>
        <Feather name="minus" size={20} color={colors.text} />
      </Pressable>
    </View>
  );
}

const Label = ({ children }: { children: string }) => <Text style={styles.label}>{children}</Text>;
const Wrap = ({ children }: { children: React.ReactNode }) => <View style={styles.wrap}>{children}</View>;

function Seg({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.seg, on && styles.segOn]}>
      <Text style={[styles.segText, on && { color: colors.primaryText }]}>{label}</Text>
    </Pressable>
  );
}

function Small({ icon, label, onPress }: { icon: 'phone' | 'message-circle'; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.small}>
      <Feather name={icon} size={18} color={colors.text} />
      <Text style={{ fontWeight: '700', color: colors.text }}>{label}</Text>
    </Pressable>
  );
}

// לשימוש חיצוני: תאריך + דקות מתחילת היום
export const atMinute = (day: Date, m: number) => { const d = startOfDay(day); d.setMinutes(m); return d; };

const FREE = '#DDF3E4';
const TAKEN = '#E2E2E2';
const ORIG = '#FFE7A8'; // התור המקורי

const styles = themed(() => StyleSheet.create({
  holiday: { fontSize: 9, fontWeight: '700', color: colors.accent, textAlign: 'center' },
  suggest: {
    marginTop: 4, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  suggestLine: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  suggestName: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  suggestPhone: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -8 },
  dot: { width: 12, height: 12, borderRadius: 3, marginStart: 6 },
  legendText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  timeRow: { flexDirection: 'row', gap: 6 },
  timeCell: { flex: 1, minHeight: 52 },
  timeBox: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, paddingVertical: 6, borderWidth: 1 },
  timeFree: { backgroundColor: FREE, borderColor: '#A9DDB9' },
  timeTight: { backgroundColor: '#F4F4F4', borderColor: '#E0E0E0', opacity: 0.7 },
  timeTaken: { backgroundColor: TAKEN, borderColor: '#CFCFCF' },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -6 },
  navBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  weekTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  grid: { gap: 3 },
  gridRow: { flexDirection: 'row', gap: 3 },
  gridTime: { width: 40, justifyContent: 'center', alignItems: 'center' },
  gridTimeText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  gridHead: { flex: 1, alignItems: 'center', paddingBottom: 2 },
  gridHeadDay: { fontSize: 12, fontWeight: '700', color: colors.muted },
  gridHeadDate: { fontSize: 16, fontWeight: '800', color: colors.text },
  gridCell: { flex: 1, height: 40, borderRadius: 7, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 1 },
  cellClosed: { backgroundColor: '#FBE6EC', borderColor: '#FBE6EC' },
  cellText: { fontSize: 10, lineHeight: 12, fontWeight: '600', color: colors.muted, textAlign: 'center' },
  saveBar: { paddingHorizontal: 20, paddingBottom: 12, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chosen: { fontSize: 15, fontWeight: '800', color: colors.text, textAlign: 'center' },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderRadius: 999, borderWidth: 1, borderColor: colors.border, padding: 4 },
  stepBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 18, fontWeight: '800', color: colors.text, minWidth: 18, textAlign: 'center' },
  timeOrig: { backgroundColor: ORIG, borderColor: '#E0B43C', borderWidth: 2, opacity: 1 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  dialog: { backgroundColor: colors.bg, borderRadius: 20, padding: 20, gap: 12 },
  dialogTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  timeOn: { backgroundColor: colors.primary, borderColor: colors.primary, opacity: 1 },
  timeText: { fontSize: 15, fontWeight: '800', color: colors.text },
  timeSub: { fontSize: 11, fontWeight: '600', color: colors.muted, marginTop: 1 },
  sheet: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '700', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segment: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: colors.border },
  seg: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  segOn: { backgroundColor: colors.primary },
  segText: { fontWeight: '700', fontSize: 15, color: colors.text },
  small: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
}));
