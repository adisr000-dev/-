import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/T';
import Feather from '@expo/vector-icons/Feather';
import { Button, Card, Loading, Muted, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { clearShop } from '../lib/currentShop';
import { notify } from '../lib/dialog';
import { purchase, redeemCode, restorePurchases, storeAvailable } from '../lib/iap';
import { billingState, daysLeft, planById, planChange, PLANS, priceText, SMS_ADDON, staffFits, type PlanId } from '../lib/plans';
import { friendlyError, supabase } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { START, locale } from '../lib/i18n';

// "המנוי שלי": מצב הניסיון / המסלול, ניצול ההודעות, ובחירת מסלול.
// התשלום נעשה רק דרך אפל / גוגל (lib/iap.ts). בעסק ידני (בלי מסלול) — רק מידע, בלי רכישה.

type Billing = { state: string; plan: string | null; trial_ends_at: string | null; paid_until: string | null;
  sms_quota: number | null; sms_used: number; sms_extra: number; staff_limit: number | null; staff: number };

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export default function Subscription() {
  const { session, profile, shop, loading, refresh } = useAuth();
  const [b, setB] = useState<Billing | null>(null);
  const [picked, setPicked] = useState<PlanId>('pro');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    const { data, error } = await supabase.rpc('shop_billing', { p_shop_id: shop.id });
    if (!error && data) {
      const d = data as Billing;
      setB(d);
      if (d.plan && d.plan !== 'trial') setPicked(d.plan as PlanId);
    }
  }, [shop]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading) return <Loading />;
  if (!session || profile?.role !== 'barber' || !shop) return <Redirect href="/" />;
  if (!b) return <Loading />;

  const state = billingState(shop);
  const current = planById(b.plan);

  // אחרי תשלום השרת מעדכן את המסלול (הודעה מהחנות דרך RevenueCat) — ממתינים עד חצי דקה
  async function waitForServer(done: (d: Billing) => boolean): Promise<boolean> {
    for (let i = 0; i < 15; i++) {
      const { data } = await supabase.rpc('shop_billing', { p_shop_id: shop!.id });
      if (data && done(data as Billing)) return true;
      await new Promise((r) => setTimeout(r, 2000));
    }
    return false;
  }

  async function buy(product: PlanId | 'sms500') {
    setBusy(true);
    try {
      const before = b!;
      const cur = before.plan && before.plan !== 'trial' && state === 'active' ? (before.plan as PlanId) : null;
      await purchase(shop!.id, product, cur, change === 'upgrade');
      const ok = await waitForServer((d) => product === 'sms500'
        ? (d.sms_extra ?? 0) > (before.sms_extra ?? 0)
        : change === 'downgrade' || (d.plan === product && d.state === 'active'));
      await refresh();
      await load();
      if (!ok) notify('התשלום התקבל', 'העדכון יופיע תוך כמה דקות. אפשר לסגור את המסך.');
      else notify('תודה! ✓', product === 'sms500' ? `נוספו ${SMS_ADDON.sms} הודעות.` : change === 'downgrade' ? `המסלול יתחלף ל${planById(product)?.name ?? ''} בחידוש הבא.` : 'המנוי פעיל.');
    } catch (e) {
      const m = (e as { message?: string })?.message ?? '';
      if (m !== 'CANCELLED') notify('הרכישה לא הושלמה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function coupon() {
    try {
      await redeemCode(shop!.id);
      notify('קוד קופון', 'אחרי שהקוד מומש, המסלול יתעדכן כאן תוך כמה דקות.');
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    }
  }

  async function restore() {
    setBusy(true);
    try {
      await restorePurchases(shop!.id);
      await refresh();
      await load();
      notify('בוצע', 'אם היה מנוי פעיל — הוא שוחזר.');
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const status = state === 'manual' ? { title: 'החשבון שלך מנוהל ישירות מול Torim', sub: 'אין צורך לבחור מסלול.', color: colors.success }
    : state === 'trial' ? { title: `תקופת ניסיון — נשארו ${daysLeft(b.trial_ends_at)} ימים`, sub: `עד ${fmtDate(b.trial_ends_at)}. בחרו מסלול כדי להמשיך בלי הפסקה.`, color: colors.accent }
    : state === 'active' ? { title: `מסלול ${current?.name ?? ''} פעיל`, sub: `מתחדש אוטומטית. בתוקף עד ${fmtDate(b.paid_until)}.`, color: colors.success }
    : state === 'grace' ? { title: 'המנוי הסתיים', sub: 'הלקוחות עדיין יכולים לקבוע תורים בימים הקרובים. בחרו מסלול כדי שזה לא ייעצר.', color: colors.danger }
    : { title: 'המנוי לא פעיל', sub: 'קביעת תורים ללקוחות נעצרה. שום מידע לא נמחק — בחירת מסלול מחזירה הכל מיד.', color: colors.danger };

  const canBuy = state !== 'manual' && storeAvailable();
  const target = planById(picked)!;
  const change = planChange(b.plan, state === 'active', picked);
  const fits = staffFits(b.staff, picked);
  const buyTitle = change === 'upgrade' ? `שדרוג ל${target.name} — ${priceText(target.price)} לחודש`
    : change === 'downgrade' ? `מעבר ל${target.name} מהחידוש הבא`
    : `המשך — ${priceText(target.price)} לחודש`;
  const changeNote = change === 'upgrade'
    ? `השדרוג מיידי. על הימים שנשארו במסלול ${current?.name ?? ''} מקבלים זיכוי יחסי מהחנות, ומתחילה תקופה חדשה במחיר ${target.name}.`
    : change === 'downgrade'
      ? `המסלול הנוכחי נשאר עד ${fmtDate(b.paid_until)}, ומהחידוש הבא תחויב לפי ${target.name}.`
      : null;

  return (
    <Screen>
      <Card style={[styles.status, { borderRightColor: status.color }]}>
        <Text style={styles.statusTitle}>{status.title}</Text>
        <Muted>{status.sub}</Muted>
        {b.sms_quota != null ? (
          <View style={{ gap: 6, marginTop: 6 }}>
            <View style={styles.meter}><View style={[styles.meterFill, { width: `${Math.min(100, (b.sms_used / Math.max(1, b.sms_quota)) * 100)}%` }]} /></View>
            <Text style={styles.small}>{`SMS החודש: ${b.sms_used} מתוך ${b.sms_quota}${b.sms_extra ? ` · ועוד ${b.sms_extra} מחבילות תוספת` : ''}`}</Text>
            <Text style={styles.small}>כשההודעות נגמרות, התזכורות ממשיכות לצאת בפוש — בחינם.</Text>
          </View>
        ) : null}
      </Card>

      {state !== 'manual' ? (
        <>
          <Text style={styles.h2}>בחירת מסלול</Text>
          {PLANS.map((p) => {
            const on = picked === p.id;
            const isCurrent = state === 'active' && b.plan === p.id;
            return (
              <Pressable key={p.id} onPress={() => setPicked(p.id)} style={[styles.plan, on && { borderColor: colors.primary }]}>
                <View style={styles.planHead}>
                  <Feather name={on ? 'check-circle' : 'circle'} size={22} color={on ? colors.primary : colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planName}>{p.name}{isCurrent ? ' · המסלול שלך' : ''}</Text>
                    <Text style={styles.small}>{p.tagline}</Text>
                  </View>
                  <Text style={styles.price}>{priceText(p.price)}<Text style={styles.small}> / חודש</Text></Text>
                </View>
                {on ? p.features.map((f) => (
                  <View key={f} style={styles.feat}><Feather name="check" size={16} color={colors.success} /><Text style={styles.featText}>{f}</Text></View>
                )) : null}
                {p.popular ? <View style={styles.popular}><Text style={styles.popularText}>הפופולרי ביותר</Text></View> : null}
              </Pressable>
            );
          })}
          {canBuy ? (
            <>
              {!fits ? (
                <Muted style={styles.warn}>{`במסלול ${target.name} אפשר עד ${target.staff} אנשי צוות, ויש לך ${b.staff} פעילים. כדי לעבור, השביתו קודם אנשי צוות במסך "צוות".`}</Muted>
              ) : changeNote ? <Muted style={styles.legal}>{changeNote}</Muted> : null}
              <Button title={buyTitle} onPress={() => buy(picked)} loading={busy} disabled={change === 'same' || !fits} />
              {state === 'active' ? (
                <Button title={`חבילת תוספת: ${SMS_ADDON.sms} הודעות SMS — ${priceText(SMS_ADDON.price)}`} variant="outline" onPress={() => buy('sms500')} loading={busy} />
              ) : null}
              <Pressable onPress={coupon} disabled={busy}><Text style={styles.link}>יש לי קוד קופון</Text></Pressable>
              <Pressable onPress={restore} disabled={busy}><Text style={styles.link}>שחזור רכישות</Text></Pressable>
              <Muted style={styles.legal}>
                {'המנוי מתחדש אוטומטית מדי חודש ומחויב בחשבון ה-App Store / Google Play שלך, אלא אם בוטל לפחות 24 שעות לפני סוף התקופה. ניהול וביטול המנוי — בהגדרות החשבון בחנות.'}
              </Muted>
            </>
          ) : (
            <Muted style={styles.legal}>{Platform.OS === 'web' ? 'בחירת מסלול ותשלום — באפליקציה לאייפון (נכנסים עם אותו שם משתמש וסיסמה).' : 'בחירת מסלול תיפתח בעדכון הקרוב של האפליקציה.'}</Muted>
          )}
          {state === 'locked' ? (
            <Button title="התנתקות" variant="outline" onPress={async () => { await supabase.auth.signOut(); await clearShop(); await refresh(); router.replace('/'); }} />
          ) : null}
          <View style={styles.legalLinks}>
            <Pressable onPress={() => router.push('/terms')}><Text style={styles.link}>תנאי שימוש</Text></Pressable>
            <Pressable onPress={() => router.push('/privacy')}><Text style={styles.link}>מדיניות פרטיות</Text></Pressable>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  status: { gap: 4, borderRightWidth: 5 },
  statusTitle: { fontSize: 18, fontWeight: '900', color: colors.text, textAlign: START },
  meter: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  meterFill: { height: 8, backgroundColor: colors.primary },
  small: { fontSize: 13, color: colors.muted, textAlign: START },
  h2: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: START, marginTop: 6 },
  plan: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 2, borderColor: colors.border, padding: 14, gap: 8, overflow: 'hidden' },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  planName: { fontSize: 17, fontWeight: '800', color: colors.text, textAlign: START },
  price: { fontSize: 18, fontWeight: '900', color: colors.text },
  feat: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 32 },
  featText: { flex: 1, fontSize: 14, color: colors.text, textAlign: START },
  popular: { backgroundColor: colors.accent, marginHorizontal: -14, marginBottom: -14, marginTop: 4, paddingVertical: 4 },
  popularText: { color: '#fff', fontWeight: '800', textAlign: 'center' },
  link: { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline', textAlign: 'center', paddingVertical: 6 },
  legal: { fontSize: 12, textAlign: 'center' },
  warn: { fontSize: 13, textAlign: 'center', color: colors.danger },
  legalLinks: { flexDirection: 'row', justifyContent: 'center', gap: 20 },
}));
