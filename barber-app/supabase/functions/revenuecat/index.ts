// פונקציית שרת (Supabase Edge Function) בשם revenuecat.
// RevenueCat קורא לה אחרי כל רכישה / חידוש / שדרוג / ביטול / החזר כספי באפל או בגוגל.
// היא לא סומכת על תוכן ההודעה: שואלת את RevenueCat מה מצב המנוי של העסק עכשיו, ומעדכנת את המסד.
//
// הגדרות (Supabase → Edge Functions → Secrets):
//   RC_WEBHOOK_AUTH — סיסמה ארוכה שאתם ממציאים, ומדביקים גם ב-RevenueCat בשדה Authorization של ה-webhook
//   RC_SECRET_KEY   — המפתח הסודי של RevenueCat (מתחיל ב-sk_), מ-RevenueCat → Project settings → API keys
// בפריסה: לכבות "Verify JWT" (RevenueCat לא שולח מפתח של Supabase, הבדיקה נעשית עם RC_WEBHOOK_AUTH).

export const PLAN_OF: Record<string, 'basic' | 'pro' | 'gold'> = {
  'torim.basic.monthly': 'basic',
  'torim.pro.monthly': 'pro',
  'torim.gold.monthly': 'gold',
};
export const SMS_PACKS: Record<string, number> = { 'torim.sms.500': 500 };
const RANK = { basic: 1, pro: 2, gold: 3 } as const;

type Sub = { expires_date?: string | null; refunded_at?: string | null };
type NonSub = { id?: string; store_transaction_id?: string };
export type Subscriber = {
  subscriptions?: Record<string, Sub>;
  non_subscriptions?: Record<string, NonSub[]>;
};

/** בגוגל מזהה המוצר מגיע עם הסיומת של התוכנית ("torim.pro.monthly:monthly").
 *  באפל המזהה של פרו נוצר עם T גדולה ("Torim.pro.monthly"), ולכן משווים בלי הבדל בין אותיות גדולות לקטנות. */
const baseId = (id: string) => id.split(':')[0].toLowerCase();

/** מה מצב המנוי לפי RevenueCat: מסלול פעיל ותוקף, או null ומתי הסתיים המנוי האחרון */
export function planFromSubscriber(s: Subscriber, now = Date.now()): { plan: 'basic' | 'pro' | 'gold' | null; paidUntil: string | null } {
  let best: { plan: 'basic' | 'pro' | 'gold'; until: number } | null = null;
  let lastEnd = 0;
  for (const [id, sub] of Object.entries(s.subscriptions ?? {})) {
    const plan = PLAN_OF[baseId(id)];
    if (!plan) continue;
    const exp = sub.expires_date ? Date.parse(sub.expires_date) : NaN;
    const refunded = sub.refunded_at ? Date.parse(sub.refunded_at) : NaN;
    const end = Number.isNaN(refunded) ? exp : Math.min(Number.isNaN(exp) ? refunded : exp, refunded);
    if (Number.isNaN(end)) continue;
    if (end > now) {
      // שני מנויים פעילים (רגע של שדרוג) — המסלול הגבוה קובע
      if (!best || RANK[plan] > RANK[best.plan] || (plan === best.plan && end > best.until)) best = { plan, until: end };
    } else lastEnd = Math.max(lastEnd, end);
  }
  if (best) return { plan: best.plan, paidUntil: new Date(best.until).toISOString() };
  return { plan: null, paidUntil: lastEnd ? new Date(lastEnd).toISOString() : null };
}

/** חבילות SMS שנקנו (כל רכישה עם מזהה משלה, כדי לא לספור פעמיים) */
export function smsPurchases(s: Subscriber): { id: string; product: string; count: number }[] {
  const out: { id: string; product: string; count: number }[] = [];
  for (const [id, list] of Object.entries(s.non_subscriptions ?? {})) {
    const count = SMS_PACKS[baseId(id)];
    if (!count) continue;
    for (const p of list ?? []) {
      const key = p.store_transaction_id || p.id;
      if (key) out.push({ id: key, product: baseId(id), count });
    }
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** לאילו עסקים נוגעת ההודעה (מזהה המשתמש ב-RevenueCat = מזהה העסק) */
export function shopIds(event: Record<string, unknown>): string[] {
  const ids = new Set<string>();
  const add = (v: unknown) => { if (typeof v === 'string' && UUID.test(v)) ids.add(v.toLowerCase()); };
  add(event.app_user_id);
  add(event.original_app_user_id);
  for (const k of ['aliases', 'transferred_from', 'transferred_to']) {
    const v = event[k];
    if (Array.isArray(v)) v.forEach(add);
  }
  return [...ids];
}

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void } | undefined;

if (typeof Deno !== 'undefined') {
  const env = (k: string) => Deno!.env.get(k) ?? '';
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: env('SUPABASE_SERVICE_ROLE_KEY'),
        Authorization: `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`);
  };

  Deno.serve(async (req) => {
    const auth = env('RC_WEBHOOK_AUTH');
    if (req.method !== 'POST' || !auth || req.headers.get('Authorization') !== auth) {
      return new Response('unauthorized', { status: 401 });
    }
    let body: { event?: Record<string, unknown> };
    try { body = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
    const event = body.event ?? {};
    if (event.type === 'TEST') return new Response('ok');

    try {
      for (const shop of shopIds(event)) {
        const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(shop)}`, {
          headers: { Authorization: `Bearer ${env('RC_SECRET_KEY')}` },
        });
        if (!r.ok) throw new Error(`revenuecat: ${r.status}`);
        const subscriber = ((await r.json()) as { subscriber?: Subscriber }).subscriber ?? {};
        const { plan, paidUntil } = planFromSubscriber(subscriber);
        await rpc('store_sync', { p_shop: shop, p_plan: plan, p_paid_until: paidUntil });
        for (const p of smsPurchases(subscriber)) {
          await rpc('store_add_sms', { p_shop: shop, p_event: p.id, p_product: p.product, p_count: p.count });
        }
      }
    } catch (e) {
      console.error(e);
      // RevenueCat ינסה שוב מאוחר יותר
      return new Response('error', { status: 500 });
    }
    return new Response('ok');
  });
}
