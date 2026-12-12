// המסלולים של Torim. המספרים כאן חייבים להתאים ל-plan_sms / plan_staff בעדכון 024.

export type PlanId = 'basic' | 'pro' | 'gold';
export type Plan = { id: PlanId; name: string; tagline: string; price: number; sms: number; staff: number | null; popular?: boolean; features: string[] };

/**
 * מתג ההשקה: כל עוד false — פתיחת עסק עצמאית מוסתרת (בלי קישורים, /signup מפנה ל-/join).
 * מדליקים אותו רק בגרסה שבה הרכישה דרך אפל / גוגל עובדת (lib/iap.ts), כדי שאף אחד
 * לא יגיע לסוף הניסיון בלי דרך לשלם.
 */
export const SAAS_LIVE = false;

export const TRIAL_DAYS = 30;
export const TRIAL_SMS = 50;
export const GRACE_DAYS = 7;

export const PLANS: Plan[] = [
  {
    id: 'basic', name: 'בסיס', tagline: 'לעצמאי שעובד לבד', price: 79.9, sms: 200, staff: 1,
    features: ['יומן תורים וקביעת תור אונליין', 'תזכורות ללקוחות בפוש — ללא הגבלה', '200 הודעות SMS בחודש', 'רשימת לקוחות וייבוא אנשי קשר', 'איש צוות אחד'],
  },
  {
    id: 'pro', name: 'פרו', tagline: 'לעסק עם צוות', price: 119.9, sms: 500, staff: 5, popular: true,
    features: ['כל מה שיש בבסיס', '500 הודעות SMS בחודש', 'עד 5 אנשי צוות, יומן לכל אחד', 'הפסקות ושעות נפרדות לכל איש צוות', 'רשימת המתנה ותורים קבועים'],
  },
  {
    id: 'gold', name: 'זהב', tagline: 'לעסקים גדולים ורשתות', price: 169.9, sms: 1000, staff: null,
    features: ['כל מה שיש בפרו', '1,000 הודעות SMS בחודש', 'אנשי צוות ללא הגבלה', 'עדיפות בתמיכה'],
  },
];

export const SMS_ADDON = { sms: 500, price: 39.9 };

export const planById = (id?: string | null) => PLANS.find((p) => p.id === id);
export const priceText = (n: number) => `₪${n.toFixed(2)}`;

export type BillingState = 'manual' | 'trial' | 'active' | 'grace' | 'locked';
type BillingShop = { plan?: string | null; trial_ends_at?: string | null; paid_until?: string | null };

/** אותו חישוב כמו shop_billing_state בעדכון 024 */
export function billingState(shop: BillingShop, now: Date = new Date()): BillingState {
  if (!shop.plan) return 'manual';
  const t = now.getTime();
  const paid = shop.paid_until ? new Date(shop.paid_until).getTime() : -Infinity;
  const trial = shop.trial_ends_at ? new Date(shop.trial_ends_at).getTime() : -Infinity;
  if (shop.plan !== 'trial' && paid > t) return 'active';
  if (shop.plan === 'trial' && trial > t) return 'trial';
  if (Math.max(paid, trial) + GRACE_DAYS * 86400000 > t) return 'grace';
  return 'locked';
}

/** כמה ימים נשארו (מעוגל למעלה) עד תאריך, 0 אם עבר */
export function daysLeft(iso: string | null | undefined, now: Date = new Date()): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / 86400000));
}

export type PlanChange = 'new' | 'same' | 'upgrade' | 'downgrade';
const RANK: Record<string, number> = { basic: 1, pro: 2, gold: 3 };

/** מעבר בין מסלולים. שדרוג: מיידי, החנות מזכה על החלק שלא נוצל ומחייבת מחיר מלא. שנמוך: מהחידוש הבא */
export function planChange(current: string | null | undefined, active: boolean, target: PlanId): PlanChange {
  if (!active || !current || !RANK[current]) return 'new';
  if (current === target) return 'same';
  return RANK[target] > RANK[current] ? 'upgrade' : 'downgrade';
}

/** אפשר לעבור למסלול רק אם מספר אנשי הצוות הפעילים נכנס בו */
export const staffFits = (activeStaff: number, target: PlanId) => {
  const lim = planById(target)?.staff;
  return lim == null || activeStaff <= lim;
};
