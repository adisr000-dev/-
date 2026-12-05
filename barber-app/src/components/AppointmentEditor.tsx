import Feather from '@expo/vector-icons/Feather';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { findCustomers, type Customer } from '../lib/customers';
import { ask } from '../lib/dialog';
import {
  addDays, dayLabel, fmtDate, fmtMin, gridRange, hoursForStaff, minutesOfDay, nextDays, startOfDay, toMin,
} from '../lib/slots';
import { friendlyError, supabase, type Appointment, type Service, type Staff, type StaffHours, type WorkingHours } from '../lib/supabase';
import { colors } from '../lib/theme';
import { Button, Chip, Field, Muted } from './ui';

export type EditorTarget =
  | { appt: Appointment }
  | { start: Date; staffId: string | null; kind?: 'booking' | 'block'; customer?: { name: string; phone: string } };

type Props = {
  target: EditorTarget | null;
  shopId: string;
  team: Staff[];
  services: Service[];
  hours: WorkingHours[];
  staffHours: StaffHours[];
  onClose: () => void;
  onSaved: () => void;
};

const BLOCK_LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

// חלון לקביעה, עריכה, העברה וביטול של תור — ולחסימת שעות ("תור שמור")
export function AppointmentEditor({ target, shopId, team, services, hours, staffHours, onClose, onSaved }: Props) {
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dayAppts, setDayAppts] = useState<Appointment[]>([]);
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
      setMinute(null); // בעריכה לא מסמנים כלום — התור המקורי צבוע בנפרד
      setBlockLen(Math.round((e.getTime() - s.getTime()) / 60000));
    } else {
      setKind(target.kind ?? 'booking');
      setName(target.customer?.name ?? ''); setPhone(target.customer?.phone ?? ''); setNote('');
      setServiceId(services[0]?.id ?? null);
      setStaffId(target.staffId ?? activeTeam[0]?.id ?? '');
      setDay(startOfDay(target.start));
      setMinute(minutesOfDay(target.start));
      setBlockLen(30);
    }
    typed.current = false;
    setSuggest([]);
    setConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const service = services.find((s) => s.id === serviceId) ?? null;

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

  // התורים של אותו יום אצל איש הצוות שנבחר — כדי להראות מה תפוס ומה פנוי
  useEffect(() => {
    if (!target || !staffId) return setDayAppts([]);
    let alive = true;
    let q = supabase.from('appointments').select('*')
      .eq('shop_id', shopId).eq('status', 'booked')
      .lt('starts_at', addDays(day, 1).toISOString()).gt('ends_at', day.toISOString());
    if (staffId !== 'all') q = q.eq('staff_id', staffId);
    q.then(({ data }) => {
      if (alive) setDayAppts(((data as Appointment[]) ?? []).filter((a) => a.id !== existing?.id));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, staffId, day.getTime(), shopId]);

  const dur = kind === 'booking' ? (service?.duration_min ?? blockLen) : blockLen;
  // מצב כל משבצת: תפוסה (ומי קבע), אין מספיק זמן עד התור הבא, או פנויה
  const slotState = (m: number): { taken?: Appointment; tight?: boolean } => {
    const s = day.getTime() + m * 60000;
    const e = s + dur * 60000;
    const taken = dayAppts.find((a) => new Date(a.starts_at).getTime() <= s && new Date(a.ends_at).getTime() > s);
    if (taken) return { taken };
    const tight = dayAppts.some((a) => new Date(a.starts_at).getTime() < e && new Date(a.ends_at).getTime() > s);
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
  const origHere = !!orig && orig.day === day.getTime() && orig.staff === staffId;
  const isOrig = (m: number) => origHere && m >= orig!.min && m < orig!.min + orig!.len;
  const startMin = minute ?? (orig && orig.day === day.getTime() ? orig.min : null);

  // שעות היום שנבחר (כל 15 דקות), כולל השעה הנוכחית של התור גם אם היא מחוץ לשעות הפעילות
  const times = useMemo(() => {
    const h = staffId && staffId !== 'all' ? hoursForStaff(staffId, day.getDay(), staffHours, hours) : hours.find((x) => x.weekday === day.getDay());
    const [from, to] = h?.is_open ? [toMin(h.open_time), toMin(h.close_time)] : gridRange(hours);
    const list: number[] = [];
    for (let m = from; m < to; m += 15) list.push(m);
    if (startMin !== null && !list.includes(startMin)) list.push(startMin);
    return list.sort((a, b) => a - b);
  }, [hours, staffHours, staffId, day, startMin]);

  const days = useMemo(() => {
    const list = nextDays(60);
    if (!list.some((d) => d.getTime() === day.getTime())) list.unshift(day);
    return list;
  }, [day]);

  // בונה את השורות לשמירה. מחזיר הודעת שגיאה אם חסר משהו
  function buildRows(starts: Date, sid?: string) {
    let length = blockLen;
    if (kind === 'booking') {
      if (name.trim().length < 2) return 'נא למלא שם לקוח.';
      if (!/^[0-9+\- ]{9,15}$/.test(phone.trim())) return 'נא למלא מספר טלפון תקין.';
      if (!service && !existing) return 'נא לבחור שירות.';
      length = service?.duration_min ?? blockLen;
    }
    const ends = new Date(starts.getTime() + length * 60000);

    const staffIds = sid ? [sid] : staffId === 'all' ? activeTeam.map((t) => t.id) : [staffId];
    return staffIds.map((sid) => ({
      shop_id: shopId,
      staff_id: sid,
      staff_name: team.find((t) => t.id === sid)?.name ?? '',
      kind,
      service_id: kind === 'booking' ? (service?.id ?? existing?.service_id ?? null) : null,
      service_name: kind === 'booking' ? (service?.name ?? existing?.service_name ?? '') : 'חסימה',
      customer_name: kind === 'booking' ? name.trim() : (note.trim().length >= 2 ? note.trim() : 'שמור'),
      customer_phone: kind === 'booking' ? phone.trim() : '',
      starts_at: starts.toISOString(),
      ends_at: ends.toISOString(),
    }));
  }

  // כותב את התור (עדכון או חדש). מחזיר שגיאה או null
  async function write(starts: Date, sid?: string): Promise<string | null> {
    const rows = buildRows(starts, sid);
    if (typeof rows === 'string') return rows;
    const { error: e } = existing
      ? await supabase.from('appointments').update(rows[0]).eq('id', existing.id)
      : await supabase.from('appointments').insert(rows);
    return e ? friendlyError(e) : null;
  }

  async function save() {
    setError('');
    if (startMin === null) return setError('נא לבחור שעה.');
    setSaving(true);
    const err = await write(atMinute(day, startMin));
    setSaving(false);
    if (err) return setError(err);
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
      isBlock ? 'ביטול חסימה' : 'ביטול תור',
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
                {services.map((s) => (
                  <Chip key={s.id} label={`${s.name} · ${s.duration_min} ד׳`} selected={serviceId === s.id} onPress={() => setServiceId(s.id)} />
                ))}
              </Wrap>
            </>
          ) : (
            <>
              <Field label="הערה (לא חובה)" placeholder="למשל: הפסקה, שמור לחבר" value={note} onChangeText={setNote} />
              <Label>לכמה זמן?</Label>
              <Wrap>
                {BLOCK_LENGTHS.map((m) => (
                  <Chip key={m} label={m < 60 ? `${m} דק׳` : `${m / 60} שע׳`} selected={blockLen === m} onPress={() => setBlockLen(m)} />
                ))}
              </Wrap>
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

          <Label>יום</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((d) => (
              <Chip key={d.getTime()} label={`${dayLabel(d)} ${fmtDate(d)}`} selected={d.getTime() === day.getTime()} onPress={() => setDay(d)} />
            ))}
          </ScrollView>

          <Label>שעה</Label>
          <View style={styles.legend}>
            <View style={[styles.dot, { backgroundColor: FREE }]} /><Text style={styles.legendText}>פנוי</Text>
            <View style={[styles.dot, { backgroundColor: TAKEN }]} /><Text style={styles.legendText}>תפוס</Text>
            {existing ? <><View style={[styles.dot, { backgroundColor: ORIG }]} /><Text style={styles.legendText}>מקורי</Text></> : null}
            <View style={[styles.dot, { backgroundColor: colors.primary }]} /><Text style={styles.legendText}>נבחר</Text>
          </View>
          {staffId !== 'all' ? <Muted style={{ fontSize: 13, marginTop: -8 }}>אפשר ללחוץ גם על שעה תפוסה — להחלפה או לביטול התור שם.</Muted> : null}
          <View style={{ gap: 6 }}>
            {[...new Set(times.map((m) => Math.floor(m / 60)))].map((h) => (
              <View key={h} style={styles.timeRow}>
                {[0, 15, 30, 45].map((q) => {
                  const m = h * 60 + q;
                  if (!times.includes(m)) return <View key={q} style={styles.timeCell} />;
                  const { taken, tight } = slotState(m);
                  const on = m === minute;
                  const mine = isOrig(m);
                  const block = taken?.kind === 'block';
                  const canTake = !!taken && staffId !== 'all';
                  return (
                    <Pressable
                      key={q}
                      disabled={!on && !canTake && !!tight}
                      onPress={() => (taken && !on ? canTake && setConflict(taken) : setMinute(mine && m === orig!.min ? null : m))}
                      style={[
                        styles.timeCell, styles.timeBox,
                        taken ? styles.timeTaken : tight ? styles.timeTight : styles.timeFree,
                        mine && styles.timeOrig,
                        on && styles.timeOn,
                      ]}
                    >
                      <Text style={[styles.timeText, on && { color: colors.primaryText }]}>{fmtMin(m)}</Text>
                      <Text style={[styles.timeSub, on && { color: colors.primaryText }, mine && !on && { color: colors.text, fontWeight: '800' }]} numberOfLines={1}>
                        {on
                          ? 'נבחר'
                          : mine
                          ? (m === orig!.min ? 'התור המקורי' : 'המקורי')
                          : taken
                          ? `${block ? '🔒 ' : ''}${staffId === 'all' && taken.staff_name ? taken.staff_name + ': ' : ''}${taken.customer_name}`
                          : tight ? 'אין מספיק זמן' : 'פנוי'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {error ? <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 15 }}>{error}</Text> : null}

          <Button
            title={existing ? 'שמירת שינויים' : kind === 'block' ? 'חסימת השעות' : 'קביעת התור'}
            onPress={save}
            loading={saving}
          />
          {existing && (
            <Button title={existing.kind === 'block' ? 'ביטול החסימה' : 'ביטול התור'} variant="danger" onPress={remove} />
          )}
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

const styles = StyleSheet.create({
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
});
