import Feather from '@expo/vector-icons/Feather';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayHours, EXAMPLES, HELP, parse, type Ctx, type Plan } from '../lib/assistant';
import { useAuth } from '../lib/auth';
import { dataChanged } from '../lib/events';
import { friendlyError, supabase, type Appointment, type ShopCustomer } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { START } from '../lib/i18n';

type Msg = { id: number; from: 'me' | 'bot'; text: string; plan?: Exclude<Plan, { kind: 'reply' }>; state?: 'ask' | 'done' | 'no' };

// כפתור צף בדף המנהל שפותח את עוזר הפקודות (חינמי — בלי בינה מלאכותית בתשלום)
export function AssistantButton() {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.fab, { bottom: insets.bottom + 66 }]}
        accessibilityLabel="עוזר"
        hitSlop={6}
      >
        <Feather name="message-circle" size={26} color="#fff" />
      </Pressable>
      {open ? <AssistantChat onClose={() => setOpen(false)} /> : null}
    </>
  );
}

let nextId = 1;

function AssistantChat({ onClose }: { onClose: () => void }) {
  const { shop } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>([{ id: nextId++, from: 'bot', text: HELP }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ctx = useRef<Ctx | null>(null);
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);

  async function loadCtx(): Promise<Ctx | null> {
    if (!shop) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const until = new Date(today); until.setDate(until.getDate() + 120);
    const [st, sv, ln, du, hr, sh, ap, cu] = await Promise.all([
      supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort'),
      supabase.from('services').select('*').eq('shop_id', shop.id).order('created_at'),
      supabase.from('service_staff').select('*').eq('shop_id', shop.id),
      supabase.from('service_durations').select('*').eq('shop_id', shop.id),
      supabase.from('working_hours').select('*').eq('shop_id', shop.id),
      supabase.from('staff_hours').select('*').eq('shop_id', shop.id),
      supabase.from('appointments').select('*').eq('shop_id', shop.id).eq('status', 'booked')
        .gte('starts_at', today.toISOString()).lt('starts_at', until.toISOString()).order('starts_at').limit(3000),
      supabase.rpc('shop_customer_list', { p_shop_id: shop.id }),
    ]);
    ctx.current = {
      now: new Date(),
      team: st.data ?? [], services: sv.data ?? [], links: ln.data ?? [], durs: du.data ?? [],
      hours: hr.data ?? [], staffHours: sh.data ?? [], appts: (ap.data as Appointment[]) ?? [],
      // מאגר הלקוחות (אם עדכון 007 לא הורץ — פשוט בלי)
      customers: ((cu.data as ShopCustomer[] | null) ?? []).filter((c) => !c.blocked).map((c) => ({ name: c.name, phone: c.phone })),
    };
    return ctx.current;
  }

  useEffect(() => { loadCtx(); }, [shop?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50); }, [msgs]);

  const push = (m: Omit<Msg, 'id'>) => setMsgs((list) => [...list, { ...m, id: nextId++ }]);
  const update = (id: number, patch: Partial<Msg>) => setMsgs((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  async function send(input?: string) {
    const t = (input ?? text).trim();
    if (!t || busy) return;
    setText('');
    // תוכנית קודמת שלא אושרה — מבוטלת כשכותבים משהו חדש
    setMsgs((list) => list.map((m) => (m.state === 'ask' ? { ...m, state: 'no' } : m)));
    push({ from: 'me', text: t });
    setBusy(true);
    const c = ctx.current ?? (await loadCtx());
    setBusy(false);
    if (!c) return push({ from: 'bot', text: 'לא הצלחתי לטעון את נתוני המספרה. נסה שוב.' });
    const plan = parse(t, { ...c, now: new Date() });
    if (plan.kind === 'reply') push({ from: 'bot', text: plan.text });
    else push({ from: 'bot', text: plan.summary, plan, state: 'ask' });
  }

  async function confirm(m: Msg) {
    if (!m.plan || !shop || !ctx.current) return;
    update(m.id, { state: 'done' });
    setBusy(true);
    const err = await run(m.plan, shop.id, ctx.current);
    await loadCtx();
    setBusy(false);
    if (err) push({ from: 'bot', text: '❌ ' + err });
    else { push({ from: 'bot', text: '✅ בוצע!' }); dataChanged(); }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.head}>
              <Feather name="message-circle" size={22} color="#fff" />
              <View style={{ flex: 1 }}>
                <Text style={styles.headTitle}>העוזר של המספרה</Text>
                <Text style={styles.headSub}>כתוב מה לעשות — אני אבקש אישור לפני כל שינוי</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="סגירה"><Feather name="x" size={24} color="#fff" /></Pressable>
            </View>

            <ScrollView ref={scroll as never} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled">
              {msgs.map((m) => (
                <View key={m.id} style={[styles.bubble, m.from === 'me' ? styles.me : styles.bot]}>
                  <Text style={[styles.text, m.from === 'me' && { color: '#fff' }]}>{m.text}</Text>
                  {m.plan && m.state === 'ask' ? (
                    <View style={styles.actions}>
                      <Pressable style={[styles.btn, { backgroundColor: colors.success }]} onPress={() => confirm(m)} disabled={busy}>
                        <Text style={styles.btnText}>כן, לבצע</Text>
                      </Pressable>
                      <Pressable style={[styles.btn, { backgroundColor: '#888' }]} onPress={() => { update(m.id, { state: 'no' }); push({ from: 'bot', text: 'בוטל, לא שיניתי כלום.' }); }}>
                        <Text style={styles.btnText}>ביטול</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  {m.plan && m.state === 'no' ? <Text style={styles.small}>לא בוצע</Text> : null}
                </View>
              ))}
              {busy ? <ActivityIndicator color={colors.primary} style={{ alignSelf: 'center' }} /> : null}
            </ScrollView>

            {msgs.length < 4 ? (
              <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 8 }} showsHorizontalScrollIndicator={false}>
                {EXAMPLES.slice(0, 6).map((e) => (
                  <Pressable key={e} style={styles.chip} onPress={() => setText(e)}><Text style={styles.chipText}>{e}</Text></Pressable>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.inputRow}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="למשל: תבטל את התור של עדי מחר"
                placeholderTextColor={colors.muted}
                style={styles.input}
                onSubmitEditing={() => send()}
                returnKeyType="send"
                multiline={false}
              />
              <Pressable style={[styles.send, !text.trim() && { opacity: 0.4 }]} onPress={() => send()} disabled={!text.trim() || busy} accessibilityLabel="שליחה">
                <Feather name="send" size={20} color="#fff" style={{ transform: [{ scaleX: -1 }] }} />
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- ביצוע הפעולה במסד הנתונים. מחזיר הודעת שגיאה או null ----------

const iso = (d: Date) => d.toISOString();
const atTime = (day: Date, hhmm: string) => { const d = new Date(day); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };

async function run(plan: Exclude<Plan, { kind: 'reply' }>, shopId: string, c: Ctx): Promise<string | null> {
  const staffName = (id: string) => c.team.find((t) => t.id === id)?.name ?? '';
  const fail = (e: unknown) => friendlyError(e);
  try {
    switch (plan.kind) {
      case 'hours': {
        if (!plan.staffId) {
          const rows = plan.days.map((d) => {
            const cur = c.hours.find((h) => h.weekday === d);
            return {
              shop_id: shopId, weekday: d, is_open: plan.open,
              open_time: plan.open ? plan.from : (cur?.open_time ?? '09:00'),
              close_time: plan.open ? plan.to : (cur?.close_time ?? '19:00'),
            };
          });
          const { error } = await supabase.from('working_hours').upsert(rows);
          return error ? fail(error) : null;
        }
        // איש צוות: אם עדיין אין לו שעות אישיות — מעתיקים את שעות המספרה ומשנים רק את הימים שביקשו
        const rows = [0, 1, 2, 3, 4, 5, 6].map((d) => {
          const cur = dayHours(plan.staffId!, d, c);
          const base = { is_open: cur?.is_open ?? false, open_time: cur?.open_time ?? '09:00', close_time: cur?.close_time ?? '19:00' };
          const next = plan.days.includes(d)
            ? (plan.open ? { is_open: true, open_time: plan.from, close_time: plan.to } : { ...base, is_open: false })
            : base;
          return { shop_id: shopId, staff_id: plan.staffId!, weekday: d, ...next };
        });
        const { error } = await supabase.from('staff_hours').upsert(rows);
        return error ? fail(error) : null;
      }
      case 'duration': {
        const sv = c.services.find((s) => s.id === plan.serviceId)!;
        if (!plan.staffId) {
          const { error } = await supabase.from('services').update({ duration_min: plan.minutes }).eq('id', plan.serviceId);
          return error ? fail(error) : null;
        }
        const { error } = plan.minutes === sv.duration_min
          ? await supabase.from('service_durations').delete().eq('service_id', plan.serviceId).eq('staff_id', plan.staffId)
          : await supabase.from('service_durations').upsert({ shop_id: shopId, service_id: plan.serviceId, staff_id: plan.staffId, duration_min: plan.minutes });
        return error ? fail(error) : null;
      }
      case 'price': {
        const { error } = await supabase.from('services').update({ price: plan.price }).eq('id', plan.serviceId);
        return error ? fail(error) : null;
      }
      case 'cancel': {
        const { error } = await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', plan.appt.id);
        return error ? fail(error) : null;
      }
      case 'move': {
        const len = new Date(plan.appt.ends_at).getTime() - new Date(plan.appt.starts_at).getTime();
        const { error } = await supabase.from('appointments').update({
          starts_at: iso(plan.start), ends_at: iso(new Date(plan.start.getTime() + len)),
          staff_id: plan.staffId, staff_name: staffName(plan.staffId) || plan.appt.staff_name,
        }).eq('id', plan.appt.id);
        return error ? fail(error) : null;
      }
      case 'swap': return swap(plan.a, plan.b);
      case 'replace': {
        const { error } = await supabase.from('appointments').update({
          customer_name: plan.name, customer_phone: plan.phone, customer_id: null,
        }).eq('id', plan.appt.id);
        return error ? fail(error) : null;
      }
      case 'book': {
        const sv = c.services.find((s) => s.id === plan.serviceId)!;
        const { error } = await supabase.from('appointments').insert({
          shop_id: shopId, staff_id: plan.staffId, staff_name: staffName(plan.staffId), kind: 'booking',
          service_id: sv.id, service_name: sv.name, customer_name: plan.name, customer_phone: plan.phone,
          starts_at: iso(plan.start), ends_at: iso(new Date(plan.start.getTime() + plan.minutes * 60000)),
        });
        return error ? fail(error) : null;
      }
      case 'block': {
        const rows = plan.staffIds.map((sid) => ({
          shop_id: shopId, staff_id: sid, staff_name: staffName(sid), kind: 'block', service_id: null,
          service_name: 'חסימה', customer_name: 'שמור', customer_phone: '',
          starts_at: iso(atTime(plan.date, plan.from)), ends_at: iso(atTime(plan.date, plan.to)),
        }));
        const { error } = await supabase.from('appointments').insert(rows);
        if (error && /exclusion|tstzrange/.test(error.message)) return 'יש כבר תורים בזמן הזה. קודם צריך להזיז או לבטל אותם, או לחסום שעות אחרות.';
        return error ? fail(error) : null;
      }
    }
  } catch (e) {
    return fail(e);
  }
  return null;
}

// החלפה בין שני תורים: כל לקוח מקבל את השעה ואיש הצוות של השני (כמו בעורך התורים)
async function swap(a: Appointment, b: Appointment): Promise<string | null> {
  const lenA = new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime();
  const lenB = new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime();
  const restore = async () => {
    await supabase.from('appointments').update({ staff_id: a.staff_id, staff_name: a.staff_name, starts_at: a.starts_at, ends_at: a.ends_at }).eq('id', a.id);
    await supabase.from('appointments').update({ status: 'booked', staff_id: b.staff_id, staff_name: b.staff_name, starts_at: b.starts_at, ends_at: b.ends_at }).eq('id', b.id);
  };
  const r1 = await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', b.id);
  if (r1.error) return friendlyError(r1.error);
  const bStart = new Date(b.starts_at), aStart = new Date(a.starts_at);
  const r2 = await supabase.from('appointments').update({
    staff_id: b.staff_id, staff_name: b.staff_name, starts_at: b.starts_at, ends_at: iso(new Date(bStart.getTime() + lenA)),
  }).eq('id', a.id);
  if (r2.error) { await restore(); return 'אי אפשר להחליף: ' + friendlyError(r2.error); }
  const r3 = await supabase.from('appointments').update({
    status: 'booked', staff_id: a.staff_id, staff_name: a.staff_name, starts_at: a.starts_at, ends_at: iso(new Date(aStart.getTime() + lenB)),
  }).eq('id', b.id);
  if (r3.error) { await restore(); return 'אי אפשר להחליף: ' + friendlyError(r3.error); }
  return null;
}

const styles = themed(() => StyleSheet.create({
  fab: {
    position: 'absolute', right: 18, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center', elevation: 6,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 },
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, height: '88%', overflow: 'hidden', width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { backgroundColor: '#111', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 12 },
  headTitle: { color: '#fff', fontSize: 19, fontWeight: '800', textAlign: START },
  headSub: { color: '#bbb', fontSize: 12, marginTop: 2, textAlign: START },
  bubble: { maxWidth: '88%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  me: { alignSelf: 'flex-start', backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bot: { alignSelf: 'flex-end', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  text: { fontSize: 15.5, lineHeight: 23, color: colors.text, textAlign: START },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  btn: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  small: { color: colors.muted, fontSize: 12, marginTop: 6, textAlign: START },
  chip: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { color: colors.text, fontSize: 13 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card },
  input: { flex: 1, backgroundColor: colors.bg, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16, color: colors.text, textAlign: START },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
}));
