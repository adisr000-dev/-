import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/T';
import { ImportData } from '../components/ImportData';
import { Button, Card, Field, Loading, Muted, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { FEATURES, feature } from '../lib/currentShop';
import { ask, notify } from '../lib/dialog';
import { PLATFORM_NAME } from '../lib/shop';
import { friendlyError, makeDetachedClient, supabase } from '../lib/supabase';
import { START, locale } from '../lib/i18n';
import { PLANS, planById } from '../lib/plans';

// Torim — הניהול הראשי (רק למנהל הראשי): כל העסקים, פתיחת עסק חדש, צבעים, אפשרויות, איפוס סיסמה

type Row = {
  id: string; name: string; slug: string; owner_username: string | null; logo_url: string | null;
  primary_color: string | null; accent_color: string | null; background_color: string | null;
  features: Record<string, unknown> | null; bit_url: string | null; created_at: string; customers: number; upcoming: number;
  notify_sms?: boolean; sms_quota?: number | null; sms_used?: number; sms_prev?: number; sms_price?: number;
};

const PRIMARIES = ['#111111', '#1F3A5F', '#0B5D4B', '#5B2A86', '#8B1E3F', '#7A4A1E', '#2D2D2D', '#0E4C92'];
const ACCENTS = ['#C8A04A', '#E07A1F', '#2EC4B6', '#E84A5F', '#9B5DE5', '#F2C14E', '#4CAF50', '#FFFFFF'];
const WEB = process.env.EXPO_PUBLIC_BOOKING_URL?.replace(/\/$/, '');

type Billing = { id: string; plan: string | null; state: string; trial_ends_at: string | null; paid_until: string | null; sms_extra: number };
type PlanDraft = { row: Row; plan: string | null; days: string; extra: string; extraEdited?: boolean };
const STATE_TEXT: Record<string, string> = { trial: 'ניסיון', active: 'פעיל', grace: 'ימי חסד', locked: 'חסום' };
const planName = (p: string | null) => (p === 'trial' ? 'ניסיון' : planById(p)?.name ?? 'ידני (בלי מסלול)');
const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: 'numeric' }) : '');

type Lead = { id: number; name: string; phone: string; business: string; kind: string; city: string; note: string; handled: boolean; created_at: string };
type SmsSummary = { month_total: number; prev_total: number; price: number; balance: number | null; balance_at: string | null; alert_phone: string | null };

type Draft = {
  id?: string; name: string; slug: string; username: string; password: string;
  primary: string; accent: string; bit: string; features: Record<string, unknown>;
};
const empty = (): Draft => ({ name: '', slug: '', username: '', password: '', primary: PRIMARIES[0], accent: ACCENTS[0], bit: '', features: {} });

export default function Platform() {
  const { session, isPlatformAdmin, loading, refresh } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pass, setPass] = useState<{ row: Row; value: string } | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  const [sum, setSum] = useState<SmsSummary | null>(null);
  const [importFor, setImportFor] = useState<Row | null>(null);
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [alertPhone, setAlertPhone] = useState('');
  const [smsSource, setSmsSource] = useState<string | null>(null);
  const [billing, setBilling] = useState<Record<string, Billing> | null>(null);
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('platform_shops');
    if (e) return notify('שגיאה', friendlyError(e));
    const list = (data as Row[]) ?? [];
    setRows(list);
    // מחיר להודעה — קיים רק אחרי 017_sms_billing.sql
    const p = list.find((r) => r.sms_price != null)?.sms_price;
    setPrice(p == null ? null : String(Number(p)));
    // מספר השולח של Torim — קיים רק אחרי 027_sms_source.sql
    const src = await supabase.rpc('platform_get_sms_source');
    setSmsSource(src.error ? null : ((src.data as string | null) ?? ''));
    // מסלול ומנוי של כל עסק — קיים רק אחרי 025_store_billing.sql
    const b = await supabase.rpc('platform_billing');
    setBilling(b.error ? null : Object.fromEntries(((b.data as Billing[]) ?? []).map((x) => [x.id, x])));
    // פניות של בעלי עסקים — קיים רק אחרי 020_leads.sql
    const lr = await supabase.rpc('platform_leads');
    setLeads(lr.error ? null : ((lr.data as Lead[]) ?? []));
    // סיכום SMS ויתרה ב-019 — קיים רק אחרי 018_sms_balance.sql
    const r = await supabase.rpc('platform_sms_summary');
    if (!r.error && r.data) {
      const d = r.data as SmsSummary;
      setSum(d);
      setAlertPhone(d.alert_phone ?? '');
    }
  }, []);
  useFocusEffect(useCallback(() => { if (isPlatformAdmin) load(); }, [isPlatformAdmin, load]));

  if (loading) return <Loading />;
  if (!session || !isPlatformAdmin) return <Redirect href="/" />;

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  async function save() {
    if (!draft) return;
    setError('');
    const slug = draft.slug.trim().toLowerCase();
    setSaving(true);
    try {
      if (draft.id) {
        const { error: e } = await supabase.rpc('platform_update_shop', {
          p_id: draft.id, p_name: draft.name.trim(), p_slug: slug, p_primary: draft.primary, p_accent: draft.accent,
          p_background: '', p_features: draft.features, p_bit_url: draft.bit.trim(),
        });
        if (e) throw e;
      } else {
        const username = draft.username.trim().toLowerCase();
        if (draft.password.length < 6) throw new Error('Password should be at least 6');
        // 1. בדיקה שהשם, הקוד ושם המשתמש פנויים  2. משתמש לבעל העסק  3. העסק עצמו
        const chk = await supabase.rpc('platform_check_new_shop', { p_name: draft.name, p_slug: slug, p_username: username });
        if (chk.error) throw chk.error;
        const email = `${username}@torim.app`;
        const su = await makeDetachedClient().auth.signUp({ email, password: draft.password, options: { data: { full_name: draft.name.trim() } } });
        if (su.error) throw su.error;
        const { error: e } = await supabase.rpc('platform_create_shop', {
          p_name: draft.name.trim(), p_slug: slug, p_owner_email: email, p_primary: draft.primary, p_accent: draft.accent, p_background: '',
        });
        if (e) throw e;
        notify('העסק נפתח ✓', `שם העסק ללקוחות: ${draft.name.trim()}\nכניסת בעל העסק: שם משתמש ${username}`);
      }
      setDraft(null);
      load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function savePrice() {
    const v = Number((price ?? '').replace(',', '.'));
    if (!Number.isFinite(v) || v < 0) return notify('שגיאה', 'מחיר לא תקין. למשל 0.10');
    const { error: e } = await supabase.rpc('platform_set_sms_price', { p_price: v });
    if (e) return notify('שגיאה', friendlyError(e));
    notify('נשמר ✓', `מחיר להודעת SMS: ₪${v}`);
    load();
  }

  async function leadDone(l: Lead) {
    const { error: e } = await supabase.rpc('platform_lead_done', { p_id: l.id, p_done: !l.handled });
    if (e) return notify('שגיאה', friendlyError(e));
    load();
  }

  async function saveAlertPhone() {
    const { error: e } = await supabase.rpc('platform_set_alert_phone', { p_phone: alertPhone });
    if (e) return notify('שגיאה', e.message.includes('BAD_PHONE') ? 'נא לכתוב מספר נייד, למשל 0501234567.' : friendlyError(e));
    notify('נשמר ✓', alertPhone.trim() ? 'כשהחבילה תעמוד להיגמר תקבל SMS למספר הזה.' : 'לא יישלח SMS (רק פוש).');
    load();
  }

  function openPlan(r: Row) {
    const b = billing?.[r.id];
    const until = b?.plan === 'trial' ? b.trial_ends_at : b?.paid_until;
    const left = until ? Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 86400000)) : 0;
    setPlanDraft({ row: r, plan: b?.plan ?? null, days: String(left || 30), extra: String(b?.sms_extra ?? 0) });
  }

  async function savePlan() {
    if (!planDraft) return;
    const days = Number(planDraft.days);
    const extra = Number(planDraft.extra);
    if (planDraft.plan && (!Number.isInteger(days) || days < 0 || days > 3650)) return notify('שגיאה', 'מספר ימים לא תקין.');
    if (!Number.isInteger(extra) || extra < 0) return notify('שגיאה', 'מספר הודעות לא תקין.');
    const until = planDraft.plan ? new Date(Date.now() + days * 86400000).toISOString() : null;
    const { error: e } = await supabase.rpc('platform_set_plan', { p_shop_id: planDraft.row.id, p_plan: planDraft.plan, p_paid_until: until, p_sms_extra: planDraft.extraEdited ? extra : null });  // לא נגעו בשדה — לא דורסים חבילה שנקנתה בינתיים
    if (e) return notify('שגיאה', friendlyError(e));
    notify('נשמר ✓', `${planDraft.row.name}: ${planName(planDraft.plan)}${until ? ` עד ${shortDate(until)}` : ''}`);
    setPlanDraft(null);
    load();
  }

  async function saveSmsSource() {
    const { error: e } = await supabase.rpc('platform_set_sms_source', { p_phone: smsSource ?? '' });
    if (e) return notify('שגיאה', e.message.includes('BAD_PHONE') ? 'נא לכתוב מספר נייד, למשל 0501234567.' : friendlyError(e));
    notify('נשמר ✓', smsSource?.trim() ? 'קודי אימות והתראות ייצאו מהמספר הזה.' : 'ייצא בשם Torim (רק אם השם מאושר ב-019).');
    load();
  }

  async function resetPassword() {
    if (!pass) return;
    const { error: e } = await supabase.rpc('platform_set_owner_password', { p_shop_id: pass.row.id, p_password: pass.value });
    if (e) return notify('שגיאה', friendlyError(e));
    notify('הסיסמה עודכנה ✓', `שם משתמש: ${pass.row.owner_username}`);
    setPass(null);
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Title>{PLATFORM_NAME} — כל העסקים</Title>
      <Muted>{rows ? `${rows.length} עסקים` : 'טוען…'}</Muted>
      <Button title="+ פתיחת עסק חדש" onPress={() => { setError(''); setDraft(empty()); }} />
      {leads && leads.length ? (
        <Card style={{ gap: 8 }}>
          <Text style={styles.name}>{`פניות מבעלי עסקים (${leads.filter((l) => !l.handled).length} חדשות)`}</Text>
          {leads.slice(0, 30).map((l) => (
            <View key={l.id} style={[styles.bill, l.handled ? { opacity: 0.5 } : null]}>
              <Text style={[styles.billLine, { fontWeight: '700' }]}>{`${l.name}${l.business ? ` · ${l.business}` : ''}${l.kind ? ` (${l.kind})` : ''}${l.city ? ` · ${l.city}` : ''}`}</Text>
              {l.note ? <Text style={styles.billLine}>{l.note}</Text> : null}
              <Muted>{new Date(l.created_at).toLocaleString(locale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</Muted>
              <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <Pressable onPress={() => Linking.openURL(`tel:${l.phone}`)}><Text style={styles.link}>{`📞 ${l.phone}`}</Text></Pressable>
                <Pressable onPress={() => Linking.openURL(`https://wa.me/972${l.phone.replace(/^0/, '')}`)}><Text style={styles.link}>וואטסאפ</Text></Pressable>
                <Pressable onPress={() => leadDone(l)}><Text style={styles.link}>{l.handled ? 'סמן כחדשה' : '✓ טופל'}</Text></Pressable>
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {price !== null ? (
        <Card style={{ gap: 8 }}>
          <Text style={styles.name}>הודעות SMS</Text>
          {sum ? (
            <View style={styles.bill}>
              <Text style={styles.billLine}>{`נשלחו החודש בכל העסקים: ${smsBill(sum.month_total, sum.price)}`}</Text>
              <Text style={styles.billLine}>{`חודש קודם: ${smsBill(sum.prev_total, sum.price)}`}</Text>
              <Text style={[styles.billLine, sum.balance != null && sum.balance < 500 ? { color: '#C0392B', fontWeight: '700' } : null]}>
                {sum.balance == null ? 'נשארו בחבילה ב-019: בודק… (רעננו בעוד דקה)' : `נשארו בחבילה ב-019: ${sum.balance} הודעות${sum.balance < 500 ? ' — כדאי לקנות חבילה' : ''}`}
              </Text>
              {sum.balance_at ? <Muted>{`עודכן: ${new Date(sum.balance_at).toLocaleString(locale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`}</Muted> : null}
            </View>
          ) : null}
          {sum ? (
            <>
              <Field label="הטלפון שלך להתראה כשהחבילה עומדת להיגמר" value={alertPhone} onChangeText={setAlertPhone} keyboardType="phone-pad" placeholder="0501234567" />
              <Button title="שמירת טלפון להתראה" variant="outline" onPress={saveAlertPhone} />
              <Muted>תקבל SMS כשנשארות פחות מ-500 הודעות, ושוב מתחת ל-100.</Muted>
            </>
          ) : null}
          {smsSource !== null ? (
            <>
              <Field label="מספר השולח של Torim (חייב להיות מאושר ב-019)" value={smsSource} onChangeText={setSmsSource} keyboardType="phone-pad" placeholder="0501234567" />
              <Button title="שמירת מספר שולח" variant="outline" onPress={saveSmsSource} />
              <Muted>ממנו יוצאים קודי האימות בפתיחת עסק, ההתראות אליך, והודעות של עסקים שעוד לא אימתו מספר משלהם. ריק = בשם "Torim".</Muted>
            </>
          ) : null}
          <Field label="מחיר להודעת SMS שהעסקים משלמים (₪)" value={price} onChangeText={(v) => setPrice(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder="0.10" />
          <Button title="שמירת מחיר" variant="outline" onPress={savePrice} />
          <Muted>הודעה ארוכה (מעל 201 תווים) נספרת כמה הודעות — כמו ב-019.</Muted>
        </Card>
      ) : null}

      {(rows ?? []).map((r) => (
        <Card key={r.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[styles.dot, { backgroundColor: r.primary_color || '#111' }]}>
              <View style={[styles.dotInner, { backgroundColor: r.accent_color || '#C8A04A' }]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{r.name}</Text>
              <Muted>{`קוד: ${r.slug} · משתמש: ${r.owner_username ?? '—'}`}</Muted>
            </View>
          </View>
          <Muted>{`${r.customers} לקוחות · ${r.upcoming} תורים קרובים`}</Muted>
          {r.sms_price != null ? (
            <View style={styles.bill}>
              <Text style={styles.billLine}>{`SMS החודש: ${smsBill(r.sms_used ?? 0, r.sms_price)}`}</Text>
              <Text style={styles.billLine}>{`חודש קודם: ${smsBill(r.sms_prev ?? 0, r.sms_price)}`}</Text>
              {!r.notify_sms ? <Muted>SMS כבוי אצל העסק</Muted> : null}
            </View>
          ) : null}
          {billing ? (() => {
            const b = billing[r.id];
            const until = b?.plan === 'trial' ? b.trial_ends_at : b?.paid_until;
            return (
              <View style={styles.bill}>
                <Text style={styles.billLine}>{`מסלול: ${planName(b?.plan ?? null)}${b?.plan ? ` · ${STATE_TEXT[b.state] ?? b.state}` : ''}${until ? ` · עד ${shortDate(until)}` : ''}`}</Text>
                {b?.sms_extra ? <Text style={styles.billLine}>{`הודעות מחבילות תוספת: ${b.sms_extra}`}</Text> : null}
                <Pressable onPress={() => openPlan(r)}><Text style={styles.link}>שינוי מסלול</Text></Pressable>
              </View>
            );
          })() : null}
          <Muted>{FEATURES.map((f) => `${feature(r, f.key) ? '✓' : '✗'} ${f.label}`).join('   ')}</Muted>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button title="עריכה" variant="outline" onPress={() => {
                setError('');
                setDraft({ id: r.id, name: r.name, slug: r.slug, username: r.owner_username ?? '', password: '',
                  primary: r.primary_color || PRIMARIES[0], accent: r.accent_color || ACCENTS[0], bit: r.bit_url ?? '', features: r.features ?? {} });
              }} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="איפוס סיסמה" variant="outline" onPress={() => setPass({ row: r, value: '' })} />
            </View>
          </View>
          <Button title="ייבוא לקוחות ותורים מאפליקציה אחרת" variant="outline" onPress={() => setImportFor(r)} />
          {WEB ? (
            <Pressable onPress={() => Share.share({ message: `לקביעת תור ב${r.name}: ${WEB}/book/${r.slug}` })}>
              <Text style={styles.link}>שיתוף קישור לקביעת תור</Text>
            </Pressable>
          ) : null}
        </Card>
      ))}

      <Button title="התנתקות" variant="outline" onPress={async () => {
        if (!(await ask('התנתקות', 'להתנתק מהניהול הראשי?', 'התנתקות'))) return;
        await supabase.auth.signOut();
        await refresh();
        router.replace('/');
      }} />

      {/* עסק חדש / עריכה */}
      <Modal visible={!!draft} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <View style={styles.backdrop}>
          <ScrollView style={styles.sheet} contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
            {draft ? (
              <>
                <Text style={styles.sheetTitle}>{draft.id ? `עריכת ${draft.name}` : 'פתיחת עסק חדש'}</Text>
                <Field label="שם העסק (בדיוק כמו שהלקוחות יקלידו)" value={draft.name} onChangeText={(v) => set({ name: v })} />
                <Field label="קוד קצר באנגלית (גם לקישור, למשל matan)" value={draft.slug} onChangeText={(v) => set({ slug: v.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase() })} autoCapitalize="none" autoCorrect={false} />
                {!draft.id ? (
                  <>
                    <Field label="שם משתמש לבעל העסק (באנגלית)" value={draft.username} onChangeText={(v) => set({ username: v.replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase() })} autoCapitalize="none" autoCorrect={false} />
                    <Field label="סיסמה לבעל העסק (6 תווים לפחות)" value={draft.password} onChangeText={(v) => set({ password: v })} autoCapitalize="none" />
                  </>
                ) : null}

                <Text style={styles.label}>צבע ראשי</Text>
                <View style={styles.swatches}>
                  {PRIMARIES.map((c) => (
                    <Pressable key={c} onPress={() => set({ primary: c })} style={[styles.swatch, { backgroundColor: c }, draft.primary === c && styles.swatchOn]} />
                  ))}
                </View>
                <Text style={styles.label}>צבע הדגשה</Text>
                <View style={styles.swatches}>
                  {ACCENTS.map((c) => (
                    <Pressable key={c} onPress={() => set({ accent: c })} style={[styles.swatch, { backgroundColor: c, borderWidth: 1, borderColor: '#ddd' }, draft.accent === c && styles.swatchOn]} />
                  ))}
                </View>
                <View style={[styles.preview, { backgroundColor: draft.primary }]}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{draft.name || 'שם העסק'}</Text>
                  <View style={{ backgroundColor: draft.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
                    <Text style={{ color: draft.accent === '#FFFFFF' ? '#111' : '#fff', fontWeight: '800' }}>קביעת תור</Text>
                  </View>
                </View>

                {draft.id ? (
                  <>
                    <Text style={styles.label}>אפשרויות לעסק הזה</Text>
                    {FEATURES.map((f) => (
                      <View key={f.key} style={styles.switchRow}>
                        <Text style={{ fontSize: 16, color: '#111', flex: 1, textAlign: START }}>{f.label}</Text>
                        <Switch value={feature(draft, f.key)} onValueChange={(v) => set({ features: { ...draft.features, [f.key]: v } })} />
                      </View>
                    ))}
                    <Field label="קישור לתשלום בביט (לא חובה)" value={draft.bit} onChangeText={(v) => set({ bit: v })} autoCapitalize="none" />
                  </>
                ) : (
                  <Muted>לוגו, תמונות, שירותים, שעות וצוות — בעל העסק מעדכן בעצמו בדף המנהל שלו.</Muted>
                )}

                {error ? <Text style={{ color: '#C0392B', fontWeight: '700' }}>{error}</Text> : null}
                <Button title={draft.id ? 'שמירה' : 'פתיחת העסק'} onPress={save} loading={saving} />
                <Button title="ביטול" variant="outline" onPress={() => setDraft(null)} />
              </>
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {/* שינוי מסלול ידני (למשל מתנה, פיצוי, או מי ששילם בדרך אחרת) */}
      <Modal visible={!!planDraft} transparent animationType="fade" onRequestClose={() => setPlanDraft(null)}>
        <View style={[styles.backdrop, { justifyContent: 'center', padding: 20 }]}>
          <View style={[styles.sheet, { padding: 20, gap: 12, borderRadius: 24 }]}>
            {planDraft ? (
              <>
                <Text style={styles.sheetTitle}>{`מסלול של ${planDraft.row.name}`}</Text>
                <View style={styles.swatches}>
                  {[null, 'trial', ...PLANS.map((p) => p.id)].map((id) => (
                    <Pressable key={id ?? 'manual'} onPress={() => setPlanDraft({ ...planDraft, plan: id })}
                      style={[styles.chip, planDraft.plan === id && styles.chipOn]}>
                      <Text style={[styles.chipText, planDraft.plan === id && { color: '#fff' }]}>{planName(id)}</Text>
                    </Pressable>
                  ))}
                </View>
                {planDraft.plan ? (
                  <Field label={planDraft.plan === 'trial' ? 'עוד כמה ימים נגמר הניסיון' : 'בתוקף לעוד כמה ימים'} value={planDraft.days}
                    onChangeText={(v) => setPlanDraft({ ...planDraft, days: v.replace(/\D/g, '') })} keyboardType="number-pad" />
                ) : (
                  <Muted>עסק ידני: בלי מסלול ובלי חסימה, כמו העסקים שנפתחו לפני ההרשמה העצמית.</Muted>
                )}
                <Field label="הודעות SMS מחבילות תוספת" value={planDraft.extra}
                  onChangeText={(v) => setPlanDraft({ ...planDraft, extra: v.replace(/\D/g, ''), extraEdited: true })} keyboardType="number-pad" />
                <Muted>מי שמשלם דרך אפל או גוגל מתעדכן לבד. כאן משנים רק במקרים מיוחדים.</Muted>
                <Button title="שמירה" onPress={savePlan} />
                <Button title="ביטול" variant="outline" onPress={() => setPlanDraft(null)} />
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* איפוס סיסמה */}
      <ImportData shop={importFor} onClose={() => { setImportFor(null); load(); }} />

      <Modal visible={!!pass} transparent animationType="fade" onRequestClose={() => setPass(null)}>
        <View style={[styles.backdrop, { justifyContent: 'center', padding: 20 }]}>
          <View style={[styles.sheet, { padding: 20, gap: 12, borderRadius: 24 }]}>
            {pass ? (
              <>
                <Text style={styles.sheetTitle}>סיסמה חדשה ל{pass.row.name}</Text>
                <Muted>{`שם משתמש: ${pass.row.owner_username ?? ''}`}</Muted>
                <Field label="סיסמה חדשה (6 תווים לפחות)" value={pass.value} onChangeText={(v) => setPass({ ...pass, value: v })} autoCapitalize="none" />
                <Button title="שמירה" onPress={resetPassword} />
                <Button title="ביטול" variant="outline" onPress={() => setPass(null)} />
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// "12 הודעות × ₪0.10 = ₪1.20"
function smsBill(n: number, price: number) {
  const p = Number(price);
  return `${n} הודעות × ₪${p.toFixed(2)} = ₪${(n * p).toFixed(2)}`;
}

const styles = StyleSheet.create({
  bill: { gap: 2, backgroundColor: '#F4F4F5', borderRadius: 10, padding: 10 },
  billLine: { fontSize: 14, color: '#111', textAlign: START },
  page: { padding: 20, gap: 14, paddingBottom: 60, maxWidth: 760, width: '100%', alignSelf: 'center' },
  dot: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  dotInner: { width: 16, height: 16, borderRadius: 8 },
  name: { fontSize: 19, fontWeight: '800', color: '#111', textAlign: START },
  link: { color: '#0E4C92', fontWeight: '700', textAlign: START },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#F6F4F0', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '92%', width: '100%', maxWidth: 640, alignSelf: 'center' },
  sheetTitle: { fontSize: 21, fontWeight: '900', color: '#111', textAlign: START },
  label: { fontSize: 15, fontWeight: '700', color: '#111', textAlign: START },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 38, height: 38, borderRadius: 19 },
  swatchOn: { borderWidth: 3, borderColor: '#2E7D32' },
  preview: { borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#111', borderColor: '#111' },
  chipText: { fontSize: 15, fontWeight: '700', color: '#111' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
});
