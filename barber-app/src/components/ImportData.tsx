import { useMemo, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { notify } from '../lib/dialog';
import { parseAppointments, parseCustomers } from '../lib/importParse';
import { friendlyError, supabase } from '../lib/supabase';
import { Button, Chip, Muted } from './ui';

type Result = {
  customers_new: number; customers_existing: number; appointments: number; saved: boolean;
  errors: { list: string; row: number; name: string; reason: string }[];
};

// מנהל הפלטפורמה: העברת לקוחות ותורים של עסק מאפליקציה אחרת
export function ImportData({ shop, onClose }: { shop: { id: string; name: string } | null; onClose: () => void }) {
  const [tab, setTab] = useState<'customers' | 'appointments'>('customers');
  const [custText, setCustText] = useState('');
  const [apptText, setApptText] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const customers = useMemo(() => parseCustomers(custText), [custText]);
  const appointments = useMemo(() => parseAppointments(apptText), [apptText]);
  const text = tab === 'customers' ? custText : apptText;
  const setText = (v: string) => { setResult(null); (tab === 'customers' ? setCustText : setApptText)(v); };

  function close() {
    setCustText(''); setApptText(''); setResult(null); setTab('customers');
    onClose();
  }

  // בדפדפן: בחירת קובץ CSV מהמחשב
  function pickFile() {
    if (Platform.OS !== 'web') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt,text/csv,text/plain';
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
    if (commit) notify('הייבוא הסתיים ✓', 'הלקוחות והתורים נשמרו אצל העסק.');
  }

  const preview = tab === 'customers'
    ? customers.slice(0, 5).map((c) => `${c.name || '—'} · ${c.phone || 'אין טלפון'}${c.note ? ` · ${c.note}` : ''}`)
    : appointments.slice(0, 5).map((a) => `${a.date || '??'} ${a.time || '??'} · ${a.name || '—'} · ${a.phone || 'אין טלפון'} · ${a.service || 'שירות?'}${a.staff ? ` · ${a.staff}` : ''}`);

  return (
    <Modal visible={!!shop} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{`ייבוא ל${shop?.name ?? ''}`}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label={`לקוחות (${customers.length})`} selected={tab === 'customers'} onPress={() => setTab('customers')} />
            <Chip label={`תורים (${appointments.length})`} selected={tab === 'appointments'} onPress={() => setTab('appointments')} />
          </View>
          <Muted>
            {tab === 'customers'
              ? 'מדביקים מ-Excel (או CSV). שורה ראשונה: כותרות — שם, טלפון, הערות (הערות לא חובה).'
              : 'שורה ראשונה: כותרות — תאריך, שעה, שם, טלפון, שירות, ספר, דקות. חובה: תאריך ושעה, ושם או טלפון. שירות וספר — בדיוק כמו השמות באפליקציה (אחרת: הספר הראשון, 30 דקות).'}
          </Muted>
          <TextInput
            value={text} onChangeText={setText} multiline style={styles.box} textAlignVertical="top"
            placeholder={tab === 'customers' ? 'שם\tטלפון\nדני כהן\t0501234567' : 'תאריך\tשעה\tשם\tטלפון\tשירות\n15/12/2026\t10:30\tדני כהן\t0501234567\tתספורת גבר'}
          />
          {Platform.OS === 'web' ? <Button title="בחירת קובץ CSV" variant="outline" onPress={pickFile} /> : null}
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
          <Muted>הלקוחות לא מקבלים הודעה בזמן הייבוא. ייבוא חוזר של אותה רשימה לא יוצר כפילויות.</Muted>
          <Button title="סגירה" variant="outline" onPress={close} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  title: { fontSize: 20, fontWeight: '800', color: '#111', textAlign: 'right' },
  box: { minHeight: 160, maxHeight: 260, borderWidth: 1, borderColor: '#E4E0D8', borderRadius: 12, padding: 10, fontSize: 14, textAlign: 'right', color: '#111' },
  preview: { gap: 4, backgroundColor: '#F4F4F5', borderRadius: 10, padding: 10 },
  bold: { fontWeight: '700', color: '#111', textAlign: 'right' },
  line: { fontSize: 13, color: '#111', textAlign: 'right' },
});
