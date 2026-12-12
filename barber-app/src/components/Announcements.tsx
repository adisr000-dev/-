import AsyncStorage from '@react-native-async-storage/async-storage';
import Feather from '@expo/vector-icons/Feather';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { ask, notify } from '../lib/dialog';
import { fmtDate } from '../lib/slots';
import { friendlyError, supabase, type Announcement } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { Button, Card, Field, Muted, Toggle } from './ui';

// ---------- אצל הלקוח: חלון שקופץ בפתיחת האפליקציה + פס הודעה בדף הבית ----------
export function AnnouncementBanner({ shopId }: { shopId: string }) {
  const [latest, setLatest] = useState<Announcement | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const { data } = await supabase.from('announcements').select('*')
        .eq('shop_id', shopId).eq('active', true).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(1);
      const a = (data as Announcement[] | null)?.[0];
      if (!alive || !a) return;
      setLatest(a);
      // חלון קופץ — פעם אחת לכל הודעה
      const key = `seen-announcement-${a.id}`;
      if (a.popup && !(await AsyncStorage.getItem(key))) {
        setOpen(true);
        AsyncStorage.setItem(key, '1');
      }
    })();
    return () => { alive = false; };
  }, [shopId]);

  if (!latest) return null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={styles.banner}>
        <Text style={{ fontSize: 20 }}>📣</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle} numberOfLines={1}>{latest.title}</Text>
          {latest.body ? <Text style={{ color: colors.muted }} numberOfLines={1}>{latest.body}</Text> : null}
        </View>
        <Feather name="chevron-left" size={20} color={colors.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.popup} onPress={() => {}}>
            <Text style={{ fontSize: 40, textAlign: 'center' }}>📣</Text>
            <Text style={styles.popupTitle}>{latest.title}</Text>
            {latest.body ? <Text style={styles.popupBody}>{latest.body}</Text> : null}
            <Button title="סגירה" onPress={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

// ---------- אצל בעל המספרה: כתיבת הודעה ללקוחות ----------
export function AnnouncementsEditor({ shopId }: { shopId: string }) {
  const [list, setList] = useState<Announcement[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [popup, setPopup] = useState(true);
  const [push, setPush] = useState(true);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('announcements').select('*')
      .eq('shop_id', shopId).eq('active', true).order('created_at', { ascending: false }).limit(10);
    setList((data as Announcement[]) ?? []);
  }, [shopId]);
  useEffect(() => { load(); }, [load]);

  async function send() {
    if (!title.trim()) return notify('חסרה כותרת', 'נא לכתוב כותרת להודעה.');
    if (!(await ask('שליחת הודעה', push ? 'ההודעה תופיע ללקוחות באפליקציה ותישלח כהתראה לטלפונים שלהם. לשלוח?' : 'ההודעה תופיע ללקוחות באפליקציה. לפרסם?', 'שליחה'))) return;
    setSending(true);
    const { error } = await supabase.from('announcements').insert({ shop_id: shopId, title: title.trim(), body: body.trim(), popup, push });
    setSending(false);
    if (error) return notify('שגיאה', friendlyError(error));
    setTitle(''); setBody('');
    notify('נשלח ✓');
    load();
  }

  async function remove(a: Announcement) {
    if (!(await ask('הסרת הודעה', `להסיר את "${a.title}"? היא לא תופיע יותר ללקוחות.`, 'הסרה'))) return;
    const { error } = await supabase.from('announcements').update({ active: false }).eq('id', a.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  return (
    <Card style={{ gap: 12 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>📣 הודעה ללקוחות</Text>
      <Muted>למשל מבצע, שינוי בשעות או חופשה. מופיעה כחלון כשהלקוח פותח את האפליקציה, ונשלחת גם כהתראה לטלפון.</Muted>
      <Field label="כותרת" value={title} onChangeText={setTitle} placeholder="למשל: 20% הנחה השבוע!" maxLength={80} />
      <Field label="תוכן (לא חובה)" value={body} onChangeText={setBody} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
      <Row label="חלון קופץ בפתיחת האפליקציה" value={popup} onChange={setPopup} />
      <Row label="התראת פוש לטלפונים" value={push} onChange={setPush} />
      <Button title="שליחה" onPress={send} loading={sending} />
      {list.length > 0 && (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>הודעות פעילות</Text>
          {list.map((a) => (
            <View key={a.id} style={styles.item}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{a.title}</Text>
                <Muted style={{ fontSize: 13 }}>{fmtDate(new Date(a.created_at))}</Muted>
              </View>
              <Pressable onPress={() => remove(a)} hitSlop={8}>
                <Feather name="trash-2" size={18} color={colors.danger} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <Text style={{ flex: 1, fontSize: 15, color: colors.text }}>{label}</Text>
      <Toggle value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginBottom: 16, padding: 14,
    backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.accent,
  },
  bannerTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  popup: { backgroundColor: colors.bg, borderRadius: 24, padding: 24, gap: 14, maxWidth: 460, width: '100%', alignSelf: 'center' },
  popupTitle: { fontSize: 24, fontWeight: '900', color: colors.text, textAlign: 'center' },
  popupBody: { fontSize: 17, color: colors.text, textAlign: 'center', lineHeight: 25 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
}));
