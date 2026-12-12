import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './T';
import { notify } from '../lib/dialog';
import { friendlyError, supabase, type Shop } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { Button, Card, Chip, Field, Muted, Toggle } from './ui';
import { START } from '../lib/i18n';

type SmsUsage = { used: number; prev_used?: number; price?: number; quota: number | null; sender: string | null; sender_ok: boolean; ready: boolean };

// "12 הודעות × ₪0.10 = ₪1.20"
function bill(n: number, price: number) {
  const p = Number(price);
  return `${n} הודעות × ₪${p.toFixed(2)} = ₪${(n * p).toFixed(2)}`;
}

// הסבר על כל מילה מיוחדת: בהודעה שנשלחת היא מתחלפת בפרט האמיתי של התור
const TAG_HELP: [string, string][] = [
  ['#שם#', 'שם הלקוח'], ['#שירות#', 'השירות שנקבע'], ['#יום#', 'היום (מחר / יום ראשון…)'],
  ['#תאריך#', 'התאריך'], ['#שעה#', 'שעת התור'], ['#בעוד#', 'כמה זמן נשאר לתור'],
  ['#צוות#', 'מי מטפל'], ['#עסק#', 'שם העסק'],
];

type Sample = { service: string; staff: string };

// דוגמה איך ההודעה תיראה ללקוח — עם השירות והצוות של העסק עצמו
function preview(tpl: string, shopName: string, sample: Sample, soonMin = 30) {
  return tpl
    .replaceAll('#בעוד#', soonMin === 60 ? 'שעה' : 'חצי שעה')
    .replaceAll('#שם#', 'דנה').replaceAll('#שירות#', sample.service).replaceAll('#יום#', 'מחר')
    .replaceAll('#שעה#', '10:00').replaceAll('#צוות#', sample.staff).replaceAll('#עסק#', shopName).replaceAll('#תאריך#', '9 בדצמבר');
}

// חגים, שבת, תזכורות וימים לשמירה ביומן
export function ShopRules({ shop, onSaved }: { shop: Shop; onSaved: () => Promise<void> | void }) {
  const [closeHol, setCloseHol] = useState(true);
  const [erev, setErev] = useState('');
  const [noShabbat, setNoShabbat] = useState(true);
  const [keep, setKeep] = useState('');
  const [msgDay, setMsgDay] = useState('');
  const [msgHour, setMsgHour] = useState('');
  const [push, setPush] = useState(true);
  const [sms, setSms] = useState(false);
  const [dayCh, setDayCh] = useState<'push' | 'sms'>('push');
  const [soonCh, setSoonCh] = useState<'push' | 'sms'>('sms');
  const [soonMin, setSoonMin] = useState(30);
  const hasChannels = shop.remind_day_channel !== undefined; // רק אחרי 021_reminder_channels.sql
  const [usage, setUsage] = useState<SmsUsage | null>(null);
  const [sender, setSender] = useState('');
  const [sample, setSample] = useState<Sample>({ service: 'התור', staff: shop.name });
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);

  async function loadUsage() {
    const { data } = await supabase.rpc('shop_sms_usage', { p_shop_id: shop.id });
    if (data) setUsage(data as SmsUsage);
  }

  useEffect(() => {
    setCloseHol(shop.close_on_holidays ?? true);
    setErev(shop.erev_close ? shop.erev_close.slice(0, 5) : '');
    setNoShabbat(shop.no_shabbat_msgs ?? true);
    setKeep(shop.history_days == null ? '' : String(shop.history_days));
    setMsgDay(shop.msg_day ?? '');
    setMsgHour(shop.msg_hour ?? '');
    setPush(shop.notify_push ?? true);
    setSms(shop.notify_sms ?? false);
    setDayCh(shop.remind_day_channel ?? 'push');
    setSoonCh(shop.remind_soon_channel ?? 'sms');
    setSoonMin(shop.remind_soon_min ?? 30);
    setSender(shop.sms_sender ?? shop.phone ?? '');
    loadUsage();
    // שירות ואיש צוות אמיתיים של העסק, בשביל הדוגמה
    Promise.all([
      supabase.from('services').select('name').eq('shop_id', shop.id).order('created_at').limit(1),
      supabase.from('staff').select('name').eq('shop_id', shop.id).eq('active', true).order('sort').order('created_at').limit(1),
    ]).then(([sv, st]) => setSample({
      service: (sv.data?.[0] as { name?: string } | undefined)?.name || 'התור',
      staff: (st.data?.[0] as { name?: string } | undefined)?.name || shop.name,
    }));
  }, [shop]);

  // 019 שולחים לטלפון של בעל העסק הודעה עם קישור לאימות
  async function startVerify() {
    setChecking(true);
    const { error } = await supabase.rpc('sms_verify_start', { p_shop_id: shop.id, p_phone: sender });
    setChecking(false);
    if (error) return notify('שגיאה', error.message.includes('BAD_PHONE') ? 'נא לכתוב מספר נייד, למשל 0501234567.' : friendlyError(error));
    await loadUsage();
    notify('נשלחה הודעה לטלפון', 'בהודעה יש קישור. לוחצים עליו, ואחר כך חוזרים לכאן ולוחצים "בדיקה".');
  }

  // התשובה מ-019 מגיעה אחרי שנייה-שתיים, לכן בודקים פעמיים
  async function checkVerify() {
    setChecking(true);
    let res = '';
    for (let i = 0; i < 3 && res !== 'verified'; i++) {
      const { data, error } = await supabase.rpc('sms_verify_check', { p_shop_id: shop.id });
      if (error) { setChecking(false); return notify('שגיאה', friendlyError(error)); }
      res = String(data);
      if (res !== 'verified' && i < 2) await new Promise((r) => setTimeout(r, 2500));
    }
    setChecking(false);
    await loadUsage();
    notify(res === 'verified' ? 'המספר אומת ✓' : 'עדיין לא אומת',
      res === 'verified' ? 'מעכשיו ההודעות יוצאות מהמספר שלך.' : 'לחצת על הקישור בהודעה? נסה שוב בעוד דקה.');
  }

  async function save() {
    const e = erev.trim();
    if (e && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(e)) return notify('שעה לא תקינה', 'כתבו שעה כמו 14:00, או השאירו ריק.');
    const k = keep.trim();
    if (k && !(/^\d+$/.test(k) && +k <= 365)) return notify('מספר לא תקין', 'ימים לשמירה: מספר בין 0 ל-365, או ריק = תמיד.');
    if (!msgDay.trim() || !msgHour.trim()) return notify('חסר נוסח', 'נא למלא את שתי ההודעות.');
    setSaving(true);
    const { error } = await supabase.from('shops').update({
      close_on_holidays: closeHol,
      erev_close: e ? e.padStart(5, '0') : null,
      no_shabbat_msgs: noShabbat,
      history_days: k === '' ? null : Number(k),
      msg_day: msgDay.trim(),
      msg_hour: msgHour.trim(),
      notify_push: push,
      notify_sms: sms,
      ...(hasChannels ? { remind_day_channel: dayCh, remind_soon_channel: soonCh, remind_soon_min: soonMin } : {}),
    }).eq('id', shop.id);
    setSaving(false);
    if (error) return notify('שגיאה', friendlyError(error));
    await onSaved();
    notify('נשמר ✓');
  }

  return (
    <Card>
      <Text style={styles.h}>חגים ושבת</Text>
      <Row label="סגור בחגים (ראש השנה, כיפור, סוכות, פסח, שבועות)" value={closeHol} onChange={setCloseHol} />
      <Field label="ערב חג — סגירה בשעה (ריק = כמו ביום רגיל)" value={erev} onChangeText={setErev} placeholder="14:00" keyboardType="numbers-and-punctuation" />
      <Row label="לא לשלוח הודעות ללקוחות בשבת ובחג" value={noShabbat} onChange={setNoShabbat} />
      <Muted>הלקוחות לא יוכלו לקבוע תור בחג או אחרי שעת הסגירה בערב חג. אתה עדיין יכול לקבוע ידנית.</Muted>

      <View style={styles.sep} />
      <Text style={styles.h}>יומן</Text>
      <Field label="ימים לשמירה — כמה ימים אחורה רואים תורים שעברו (ריק = תמיד)" value={keep} onChangeText={setKeep} keyboardType="number-pad" placeholder="תמיד" />
      <Muted>למשל 7: רואים ביומן מי הגיע בשבוע האחרון. התורים לא נמחקים — הם נשארים בתיק הלקוח.</Muted>

      <View style={styles.sep} />
      <Text style={styles.h}>איך ההודעות מגיעות ללקוחות</Text>
      <Row label="הודעת פוש מהאפליקציה (חינם)" value={push} onChange={setPush} />
      <Row label="הודעה רגילה (SMS)" value={sms} onChange={setSms} disabled={!usage?.ready}
        hint={!usage?.ready ? 'בקרוב' : (hasChannels ? 'לתזכורות לפי הבחירה למטה, ולמי שאין לו את האפליקציה' : 'רק ללקוחות שאין להם את האפליקציה')} />
      {usage?.ready && sms ? (
        <View style={styles.smsBox}>
          {usage.price != null ? (
            <>
              <Text style={styles.smsLine}>{`החודש: ${bill(usage.used, usage.price)}`}</Text>
              <Text style={styles.smsLine}>{`חודש קודם: ${bill(usage.prev_used ?? 0, usage.price)}`}</Text>
              <Muted>הודעה ארוכה (מעל 201 תווים) נספרת כמה הודעות.</Muted>
            </>
          ) : (
            <Text style={styles.smsLine}>{usage.quota != null ? `נשלחו החודש ${usage.used} מתוך ${usage.quota} הודעות` : `נשלחו החודש ${usage.used} הודעות`}</Text>
          )}
          {usage.sender_ok ? (
            <Text style={styles.smsLine}>{`✓ ההודעות יוצאות מהמספר ${usage.sender}`}</Text>
          ) : (
            <>
              <Muted>{usage.sender
                ? 'כרגע ההודעות יוצאות בשם Torim, עם שם העסק בתחילת ההודעה. שלחנו לטלפון שלך הודעה מ-019 עם קישור — לוחצים עליו פעם אחת, ותוך כמה דקות ההודעות יתחילו לצאת מהמספר שלך. לא הגיעה הודעה? אפשר לשלוח שוב:'
                : 'כרגע ההודעות יוצאות בשם Torim. כדי שיצאו מהטלפון שלך, מאמתים אותו פעם אחת:'}</Muted>
              <Field label="הטלפון שממנו יישלחו ההודעות" value={sender} onChangeText={setSender} keyboardType="phone-pad" placeholder="0501234567" />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Button title="שליחת קישור לאימות" variant="outline" onPress={startVerify} loading={checking} /></View>
                {usage.sender ? <View style={{ flex: 1 }}><Button title="בדיקה" variant="outline" onPress={checkVerify} loading={checking} /></View> : null}
              </View>
            </>
          )}
        </View>
      ) : null}
      <Row label="הודעה בוואטסאפ" hint="דורש חיבור לוואטסאפ עסקי — בקרוב" value={false} onChange={() => {}} disabled />
      <Muted>תזכורות לפני התור, ועדכון כשאתה קובע / מזיז / מבטל תור ללקוח.</Muted>
      {hasChannels ? (
        <View style={styles.smsBox}>
          <Text style={styles.smsLine}>תזכורת יום לפני — נשלחת ב:</Text>
          <View style={styles.chips}>
            <Chip label="פוש" selected={dayCh === 'push'} onPress={() => setDayCh('push')} />
            <Chip label="SMS" selected={dayCh === 'sms'} onPress={() => setDayCh('sms')} />
          </View>
          <Text style={styles.smsLine}>תזכורת לפני התור — כמה זמן לפני:</Text>
          <View style={styles.chips}>
            <Chip label="חצי שעה" selected={soonMin === 30} onPress={() => setSoonMin(30)} />
            <Chip label="שעה" selected={soonMin === 60} onPress={() => setSoonMin(60)} />
          </View>
          <Text style={styles.smsLine}>ונשלחת ב:</Text>
          <View style={styles.chips}>
            <Chip label="פוש" selected={soonCh === 'push'} onPress={() => setSoonCh('push')} />
            <Chip label="SMS" selected={soonCh === 'sms'} onPress={() => setSoonCh('sms')} />
          </View>
          <Muted>{sms
            ? 'פוש ללקוח שאין לו את האפליקציה — יישלח לו SMS במקום.'
            : 'ה-SMS כבוי, אז כל התזכורות יישלחו בפוש (רק למי שיש את האפליקציה).'}</Muted>
        </View>
      ) : null}

      <View style={styles.sep} />
      <Text style={styles.h}>נוסח התזכורות ללקוחות</Text>
      <Muted>כותבים את ההודעה פעם אחת. מילים עם # מתחלפות לבד בפרטים של כל תור:</Muted>
      <View style={{ gap: 2 }}>
        {TAG_HELP.map(([tag, what]) => <Muted key={tag}>{`${tag} — ${what}`}</Muted>)}
      </View>
      <Muted>מתחת לכל הודעה רואים דוגמה איך הלקוח יקבל אותה.</Muted>
      <Field label="יום לפני התור" value={msgDay} onChangeText={setMsgDay} multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />
      {msgDay.trim() ? <Text style={styles.preview}>{preview(msgDay, shop.name, sample)}</Text> : null}
      <Field label={hasChannels ? `${soonMin === 60 ? 'שעה' : 'חצי שעה'} לפני התור` : 'שעה לפני התור'} value={msgHour} onChangeText={setMsgHour} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
      {msgHour.trim() ? <Text style={styles.preview}>{preview(msgHour, shop.name, sample, soonMin)}</Text> : null}

      <Button title="שמירה" onPress={save} loading={saving} />
    </Card>
  );
}

function Row({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: disabled ? 0.55 : 1 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, color: colors.text, textAlign: START }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 12, color: colors.muted, textAlign: START }}>{hint}</Text> : null}
      </View>
      <Toggle value={value} onValueChange={onChange} disabled={disabled} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  h: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: START },
  sep: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  smsBox: { gap: 8, backgroundColor: colors.bg, borderRadius: 12, padding: 12 },
  smsLine: { fontSize: 14, color: colors.text, textAlign: START },
  preview: { fontSize: 14, color: colors.text, backgroundColor: colors.bg, borderRadius: 12, padding: 12, textAlign: START, overflow: 'hidden' },
}));
