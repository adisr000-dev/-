import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './T';
import { notify } from '../lib/dialog';
import { isVCard, parseAnyCustomers, parseAppointments } from '../lib/importParse';
import { friendlyError, supabase } from '../lib/supabase';
import { Button, Chip, Muted } from './ui';
import { START } from '../lib/i18n';

type Result = {
  customers_new: number; customers_existing: number; appointments: number; saved: boolean;
  errors: { list: string; row: number; name: string; reason: string }[];
};

// ייבוא לקוחות (ותורים) לעסק: מנהל הפלטפורמה מעביר עסק מאפליקציה אחרת,
// ובעל העסק מייבא לקוחות מקובץ אנשי קשר (vCard) או מ-Excel ומסמן מי באמת לקוח
export function ImportData({ shop, onClose, owner = false }: { shop: { id: string; name: string } | null; onClose: () => void; owner?: boolean }) {
  const [tab, setTab] = useState<'customers' | 'appointments'>('customers');
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [find, setFind] = useState('');
  const [custText, setCustText] = useState('');
  const [apptText, setApptText] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => parseAnyCustomers(custText), [custText]);
  const vcard = useMemo(() => isVCard(custText), [custText]);
  const customers = useMemo(() => parsed.filter((_, i) => sel.has(i)), [parsed, sel]);
  const appointments = useMemo(() => (owner ? [] : parseAppointments(apptText)), [apptText, owner]);
  const text = tab === 'customers' ? custText : apptText;
  const setText = (v: string) => {
    setResult(null);
    if (tab === 'customers') {
      setCustText(v);
      // קובץ אנשי קשר: מתחילים בלי סימון (בטלפון יש גם משפחה וספקים). טבלה מ-Excel: הכל מסומן
      const list = parseAnyCustomers(v);
      setSel(new Set(isVCard(v) ? [] : list.map((_, i) => i)));
      setFind('');
    } else setApptText(v);
  };
  const toggle = (i: number) => { setResult(null); setSel((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; }); };
  const shownRows = useMemo(() => {
    const t = find.trim().toLowerCase();
    const d = t.replace(/\D/g, '');
    return parsed.map((c, i) => ({ c, i })).filter(({ c }) => !t || c.name.toLowerCase().includes(t) || (d && c.phone.includes(d)));
  }, [parsed, find]);
  const setShown = (on: boolean) => { setResult(null); setSel((s) => { const n = new Set(s); shownRows.forEach(({ i }) => (on ? n.add(i) : n.delete(i))); return n; }); };

  function close() {
    setCustText(''); setApptText(''); setResult(null); setTab('customers'); setSel(new Set()); setFind('');
    onClose();
  }

  // בדפדפן: בחירת קובץ CSV או קובץ אנשי קשר (vcf) מהמחשב
  function pickFile() {
    if (Platform.OS !== 'web') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt,.vcf,text/csv,text/plain,text/vcard,text/x-vcard';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      if (/\.xlsx?$/i.test(f.name)) return notify('קובץ Excel', 'ב-Excel: מסמנים הכל (Ctrl+A), מעתיקים (Ctrl+C) ומדביקים כאן בתיבה. או שומרים בשם → CSV.');
      setText(await f.text());
    };
    input.click();
  }

  async function run(commit: boolean) {
    if (!shop) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('platform_import', {
      p_shop_id: shop.id, p_customers: customers, p_appointments: appointments, p_commit: commit,
    });
    setBusy(false);
    if (error) return notify('שגיאה', friendlyError(error));
    setResult(data as Result);
    if (commit) notify('הייבוא הסתיים ✓', owner ? 'הלקוחות נשמרו ברשימת הלקוחות.' : 'הלקוחות והתורים נשמרו אצל העסק.');
  }

  const preview = tab === 'customers'
    ? []
    : appointments.slice(0, 5).map((a) => `${a.date || '??'} ${a.time || '??'} · ${a.name || '—'} · ${a.phone || 'אין טלפון'} · ${a.service || 'שירות?'}${a.staff ? ` · ${a.staff}` : ''}`);

  return (
    <Modal visible={!!shop} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{owner ? 'ייבוא לקוחות' : `ייבוא ל${shop?.name ?? ''}`}</Text>
          {owner ? null : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label={`לקוחות (${customers.length})`} selected={tab === 'customers'} onPress={() => setTab('customers')} />
              <Chip label={`תורים (${appointments.length})`} selected={tab === 'appointments'} onPress={() => setTab('appointments')} />
            </View>
          )}
          <Muted>
            {tab === 'customers'
              ? 'בוחרים קובץ אנשי קשר (vcf) או קובץ CSV, או מדביקים מ-Excel (שורה ראשונה: שם, טלפון, הערות). אחר כך מסמנים מי מהרשימה לקוח.'
              : 'שורה ראשונה: כותרות — תאריך, שעה, שם, טלפון, שירות, ספר, דקות. חובה: תאריך ושעה, ושם או טלפון. שירות וספר — בדיוק כמו השמות באפליקציה (אחרת: הספר הראשון, 30 דקות).'}
          </Muted>
          <TextInput
            value={text} onChangeText={setText} multiline style={styles.box} textAlignVertical="top"
            placeholder={tab === 'customers' ? 'שם\tטלפון\nדני כהן\t0501234567' : 'תאריך\tשעה\tשם\tטלפון\tשירות\n15/12/2026\t10:30\tדני כהן\t0501234567\tתספורת גבר'}
          />
          {Platform.OS === 'web' ? <Button title="בחירת קובץ (אנשי קשר vcf / CSV)" variant="outline" onPress={pickFile} /> : null}
          {tab === 'customers' && parsed.length ? (
            <View style={styles.preview}>
              <Text style={styles.bold}>{`${parsed.length} אנשי קשר · מסומנים לייבוא: ${customers.length}`}</Text>
              {vcard ? <Muted>סמנו רק לקוחות של העסק. בני משפחה, ספקים וחברים לא צריכים להיכנס.</Muted> : null}
              <TextInput value={find} onChangeText={setFind} placeholder="חיפוש שם או טלפון" style={styles.find} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Chip label="סימון כל המוצגים" selected={false} onPress={() => setShown(true)} />
                <Chip label="ניקוי המוצגים" selected={false} onPress={() => setShown(false)} />
              </View>
              <ScrollView style={{ maxHeight: 320 }} nestedScrollEnabled>
                {shownRows.slice(0, 500).map(({ c, i }) => (
                  <Pressable key={i} onPress={() => toggle(i)} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: sel.has(i) }}>
                    <Text style={styles.box2}>{sel.has(i) ? '☑' : '☐'}</Text>
                    <Text style={[styles.line, { flex: 1 }]}>{`${c.name || '—'} · ${c.phone || 'אין טלפון'}`}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {shownRows.length > 500 ? <Muted>מוצגים 500 ראשונים. אפשר לחפש כדי למצוא אחרים.</Muted> : null}
            </View>
          ) : null}
          {preview.length ? (
            <View style={styles.preview}>
              <Text style={styles.bold}>דוגמה מהרשימה:</Text>
              {preview.map((p, i) => <Text key={i} style={styles.line}>{p}</Text>)}
            </View>
          ) : null}

          {result ? (
            <View style={styles.preview}>
              <Text style={styles.bold}>{result.saved ? 'נשמר:' : 'בדיקה (עוד לא נשמר):'}</Text>
              <Text style={styles.line}>{`לקוחות חדשים: ${result.customers_new} · כבר היו: ${result.customers_existing}`}</Text>
              <Text style={styles.line}>{`תורים: ${result.appointments}`}</Text>
              {result.errors.length ? (
                <>
                  <Text style={[styles.bold, { color: '#C0392B' }]}>{`${result.errors.length} שורות לא ייכנסו:`}</Text>
                  {result.errors.slice(0, 30).map((e, i) => (
                    <Text key={i} style={styles.line}>{`${e.list} שורה ${e.row} (${e.name || '—'}): ${e.reason}`}</Text>
                  ))}
                </>
              ) : null}
            </View>
          ) : null}

          <Button title="1. בדיקה (בלי לשמור)" variant="outline" onPress={() => run(false)} loading={busy}
            disabled={!customers.length && !appointments.length} />
          <Button title="2. ייבוא ושמירה" onPress={() => run(true)} loading={busy} disabled={!result || result.saved} />
          <Muted>הלקוחות לא מקבלים הודעה בזמן הייבוא. ייבוא חוזר של אותה רשימה לא יוצר כפילויות. הודעות פרסום שולחים רק למי שהסכים לקבל אותן.</Muted>
          <Button title="סגירה" variant="outline" onPress={close} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  title: { fontSize: 20, fontWeight: '800', color: '#111', textAlign: START },
  box: { minHeight: 160, maxHeight: 260, borderWidth: 1, borderColor: '#E4E0D8', borderRadius: 12, padding: 10, fontSize: 14, textAlign: START, color: '#111' },
  preview: { gap: 4, backgroundColor: '#F4F4F5', borderRadius: 10, padding: 10 },
  bold: { fontWeight: '700', color: '#111', textAlign: START },
  line: { fontSize: 13, color: '#111', textAlign: START },
  find: { borderWidth: 1, borderColor: '#E4E0D8', borderRadius: 10, padding: 8, fontSize: 14, textAlign: START, color: '#111', backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  box2: { fontSize: 20, color: '#111' },
});
