import { supabase, type Appointment } from './supabase';

export type Customer = { name: string; phone: string; last: string };

// מנקה תווים שמשבשים את החיפוש ב-Supabase
export const cleanQuery = (q: string) => q.replace(/[,()%*\\]/g, ' ').trim();

// כל התורים (עבר ועתיד) של לקוחות שהשם או הטלפון שלהם מתאימים לחיפוש
export async function searchBookings(shopId: string, q: string): Promise<Appointment[]> {
  const clean = cleanQuery(q);
  if (!clean) return [];
  const { data } = await supabase
    .from('appointments').select('*')
    .eq('shop_id', shopId).eq('kind', 'booking')
    .or(`customer_name.ilike.%${clean}%,customer_phone.ilike.%${clean}%`)
    .order('starts_at', { ascending: false }).limit(300);
  return (data as Appointment[]) ?? [];
}

// לקוחות שונים (לפי טלפון) מתוך רשימת תורים. מי ששמו מתחיל באותיות שהוקלדו — ראשון
export function customersFrom(list: Appointment[], q: string): Customer[] {
  const byPhone = new Map<string, Customer>();
  for (const a of list) {
    const key = a.customer_phone.replace(/\D/g, '');
    if (!key || byPhone.has(key)) continue; // הרשימה ממוינת מהחדש לישן — שומרים את השם האחרון
    byPhone.set(key, { name: a.customer_name, phone: a.customer_phone, last: a.starts_at });
  }
  const t = cleanQuery(q).toLowerCase();
  const starts = (c: Customer) => c.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(t)) || c.phone.startsWith(t);
  const digits = t.replace(/\D/g, '');
  const match = (c: Customer) => c.name.toLowerCase().includes(t) || (!!digits && c.phone.replace(/\D/g, '').includes(digits));
  return [...byPhone.values()].filter(match).sort((a, b) => Number(starts(b)) - Number(starts(a)) || a.name.localeCompare(b.name, 'he'));
}

export async function findCustomers(shopId: string, q: string) {
  return customersFrom(await searchBookings(shopId, q), q);
}

export const samePhone = (a: string, b: string) => a.replace(/\D/g, '') === b.replace(/\D/g, '');
