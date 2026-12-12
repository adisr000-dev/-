import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { ask, notify } from '../lib/dialog';
import { dayLabel, fmtDate, fmtTime } from '../lib/slots';
import { friendlyError, supabase, type Appointment, type ShopCustomer } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { Button, Field, Muted, Toggle } from './ui';

type Page = 'menu' | 'details' | 'history' | 'notes' | 'message';

type Props = {
  shopId: string;
  customer: ShopCustomer | null;
  onClose: () => void;
  onChanged: () => void;
};

const wa = (p: string) => `https://wa.me/${p.replace(/\D/g, '').replace(/^0/, '972')}`;

// "אפשרויות לקוח": פרטים, תיק לקוח, הערות, הודעה, סטטוס, ביטול תורים ומחיקה
export function CustomerSheet({ shopId, customer, onClose, onChanged }: Props) {
  const [page, setPage] = useState<Page>('menu');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [history, setHistory] = useState<Appointment[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!customer) return;
    setPage('menu');
    setName(customer.name);
    setNote(customer.note);
    setBlocked(customer.blocked);
    setHistory(null);
    setMsg('');
  }, [customer]);

  if (!customer) return null;
  const c = customer;

  async function update(values: Partial<ShopCustomer>) {
    setSaving(true);
    const { error } = await supabase.from('shop_customers').update(values).eq('shop_id', shopId).eq('phone_key', c.phone_key);
    setSaving(false);
    if (error) { notify('שגיאה', friendlyError(error)); return false; }
    onChanged();
    return true;
  }

  // הודעה באפליקציה (פוש) ללקוח הזה
  async function sendMessage() {
    if (!msg.trim()) return notify('חסר טקסט', 'נא לכתוב את ההודעה.');
    setSaving(true);
    const { data, error } = await supabase.rpc('send_customer_message', { p_shop_id: shopId, p_key: c.phone_key, p_title: '', p_body: msg.trim() });
    setSaving(false);
    if (error) return notify('שגיאה', friendlyError(error));
    if (!data) return notify('ההודעה לא נשלחה', `ל${c.name} אין את האפליקציה בטלפון (או שלא אישר התראות), ו-SMS כבוי או שהמכסה החודשית נגמרה.`);
    setMsg('');
    setPage('menu');
    notify(data === 2 ? 'נשלח ב-SMS ✓' : 'ההודעה נשלחה ✓');
  }

  async function openHistory() {
    setPage('history');
    const { data, error } = await supabase.rpc('shop_customer_history', { p_shop_id: shopId, p_key: c.phone_key });
    if (error) return notify('שגיאה', friendlyError(error));
    setHistory((data as Appointment[]) ?? []);
  }

  async function toggleBlocked(v: boolean) {
    // הסוויץ' מראה "פעיל": כבוי = חסום
    const next = !v;
    if (next && !(await ask('חסימת לקוח', `${c.name} לא יוכל לקבוע תורים בעצמו באפליקציה ובאתר. אתה עדיין יכול לקבוע לו תורים ידנית. לחסום?`, 'חסימה'))) return;
    setBlocked(next);
    if (!(await update({ blocked: next }))) setBlocked(!next);
  }

  async function cancelFuture() {
    if (!c.next_visit) return notify('אין תורים עתידיים', `ל${c.name} אין תורים קרובים.`);
    if (!(await ask('מחיקת תורים עתידיים', `לבטל את כל התורים העתידיים של ${c.name}?`, 'ביטול התורים'))) return;
    const { data, error } = await supabase.rpc('cancel_customer_future', { p_shop_id: shopId, p_key: c.phone_key });
    if (error) return notify('שגיאה', friendlyError(error));
    notify('בוצע', `בוטלו ${data} תורים.`);
    onChanged();
    onClose();
  }

  async function remove() {
    if (!(await ask('מחיקת לקוח', `למחוק את ${c.name} מרשימת הלקוחות? התורים שלו נשארים ביומן. אם הוא יקבע תור שוב — הוא יחזור לרשימה.`, 'מחיקה'))) return;
    const { error } = await supabase.from('shop_customers').delete().eq('shop_id', shopId).eq('phone_key', c.phone_key);
    if (error) return notify('שגיאה', friendlyError(error));
    onChanged();
    onClose();
  }

  function newBooking() {
    onClose();
    router.navigate({ pathname: '/(barber)', params: { bookName: c.name, bookPhone: c.phone, t: String(Date.now()) } });
  }

  const title = page === 'details' ? 'פרטי לקוח' : page === 'history' ? 'תיק לקוח' : page === 'notes' ? 'הערות לקוח' : page === 'message' ? 'הודעה ללקוח' : 'אפשרויות לקוח';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.head}>
            {page !== 'menu' ? (
              <Pressable onPress={() => setPage('menu')} hitSlop={10}><Feather name="chevron-right" size={24} color="#fff" /></Pressable>
            ) : <View style={{ width: 24 }} />}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={styles.headTitle}>{title}</Text>
              <Text style={styles.headSub}>{c.name}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}><Feather name="x" size={24} color="#fff" /></Pressable>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
            {page === 'menu' && (
              <>
                <Row icon="user" label="פרטי לקוח" onPress={() => setPage('details')} />
                <Row icon="folder" label="תיק לקוח" hint={`${c.visits} ביקורים`} onPress={openHistory} />
                <Row icon="file-text" label="הערות לקוח" hint={c.note ? 'יש הערה' : undefined} onPress={() => setPage('notes')} />
                <Row icon="calendar" label="תור חדש" onPress={newBooking} />
                <Row icon="phone" label="התקשר" onPress={() => Linking.openURL(`tel:${c.phone}`)} />
                <Row icon="bell" label="הודעה באפליקציה" onPress={() => setPage('message')} />
                <Row icon="message-square" label="שליחת SMS" onPress={() => Linking.openURL(`sms:${c.phone}`)} />
                <Row icon="message-circle" label="שלח הודעת WhatsApp" onPress={() => Linking.openURL(wa(c.phone))} />
                <Row icon="user-check" label="סטטוס לקוח" hint={blocked ? 'חסום — לא יכול לקבוע תור לבד' : 'פעיל'}
                  right={<Toggle value={!blocked} onValueChange={toggleBlocked} />} />
                <Row icon="calendar" label="מחיקת תורים עתידיים" onPress={cancelFuture} />
                <Row icon="trash-2" label="מחיקת לקוח" danger onPress={remove} />
              </>
            )}

            {page === 'details' && (
              <View style={{ padding: 20, gap: 14 }}>
                <Field label="שם" value={name} onChangeText={setName} />
                <Info label="טלפון" value={c.phone} />
                <Info label="רשום באפליקציה" value={c.registered ? 'כן' : 'לא (קבע תור דרך המספרה או בלי חשבון)'} />
                <Info label="במאגר מאז" value={fmtDate(new Date(c.created_at))} />
                <Info label="ביקורים" value={String(c.visits)} />
                {c.last_visit ? <Info label="ביקור אחרון" value={`${fmtDate(new Date(c.last_visit))}`} /> : null}
                {c.next_visit ? <Info label="התור הבא" value={`${dayLabel(new Date(c.next_visit))} ${fmtDate(new Date(c.next_visit))} ${fmtTime(new Date(c.next_visit))}`} /> : null}
                <Button title="שמירה" loading={saving} onPress={async () => {
                  if (name.trim().length < 2) return notify('חסר שם', 'נא למלא שם (לפחות 2 אותיות).');
                  if (await update({ name: name.trim() })) setPage('menu');
                }} />
              </View>
            )}

            {page === 'message' && (
              <View style={{ padding: 20, gap: 14 }}>
                <Muted>{`ההודעה תקפוץ בטלפון של ${c.name} כהתראה מהאפליקציה.`}</Muted>
                <Field label="ההודעה" value={msg} onChangeText={setMsg} multiline maxLength={300}
                  placeholder="למשל: היי, התפנה תור מחר ב-10:00 אם מתאים לך"
                  style={{ minHeight: 120, textAlignVertical: 'top' }} />
                <Button title="שליחה" loading={saving} onPress={sendMessage} />
              </View>
            )}

            {page === 'notes' && (
              <View style={{ padding: 20, gap: 14 }}>
                <Muted>רק אתה רואה את ההערות. הן מופיעות כאן בכל פעם שפותחים את הלקוח.</Muted>
                <Field
                  label="הערות"
                  value={note}
                  onChangeText={setNote}
                  multiline
                  placeholder="למשל: מעדיף מספר 2 בצדדים, אלרגי לג׳ל, מגיע תמיד עם הבן"
                  style={{ minHeight: 140, textAlignVertical: 'top' }}
                />
                <Button title="שמירה" loading={saving} onPress={async () => { if (await update({ note: note.trim() })) setPage('menu'); }} />
              </View>
            )}

            {page === 'history' && (
              <View style={{ padding: 16, gap: 8 }}>
                {history === null ? <Muted style={{ textAlign: 'center' }}>טוען...</Muted> : null}
                {history?.length === 0 ? <Muted style={{ textAlign: 'center' }}>אין תורים</Muted> : null}
                {history?.map((a) => {
                  const s = new Date(a.starts_at);
                  const future = s.getTime() > Date.now();
                  const cancelled = a.status === 'cancelled';
                  return (
                    <View key={a.id} style={[styles.hist, future && !cancelled && { borderColor: colors.accent }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.histDate, cancelled && { textDecorationLine: 'line-through', color: colors.muted }]}>
                          {`${dayLabel(s)} ${fmtDate(s)} ${s.getFullYear()} · ${fmtTime(s)}`}
                        </Text>
                        <Muted style={{ fontSize: 13 }}>{`${a.service_name} · ${a.staff_name}`}</Muted>
                      </View>
                      <Text style={[styles.status, { color: cancelled ? colors.danger : future ? colors.accent : colors.muted }]}>
                        {cancelled ? 'בוטל' : future ? 'עתידי' : 'הגיע'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({ icon, label, hint, onPress, right, danger }: {
  icon: keyof typeof Feather.glyphMap; label: string; hint?: string; onPress?: () => void; right?: React.ReactNode; danger?: boolean;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress} disabled={!onPress}>
      <Feather name={icon} size={24} color={danger ? colors.danger : '#6B5BD2'} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
        {hint ? <Muted style={{ fontSize: 13 }}>{hint}</Muted> : null}
      </View>
      {right ?? (onPress && !danger ? <Feather name="chevron-left" size={20} color={colors.muted} /> : null)}
    </Pressable>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      <Muted>{label}</Muted>
      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, flexShrink: 1, textAlign: 'left' }}>{value}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '88%', overflow: 'hidden', width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { backgroundColor: '#111', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 10 },
  headTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  headSub: { color: '#bbb', fontSize: 13, marginTop: 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 22, paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  rowLabel: { fontSize: 17, fontWeight: '600', color: colors.text },
  hist: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: 14,
    padding: 12, borderWidth: 1, borderColor: colors.border,
  },
  histDate: { fontSize: 15, fontWeight: '700', color: colors.text },
  status: { fontWeight: '800', fontSize: 13 },
}));
