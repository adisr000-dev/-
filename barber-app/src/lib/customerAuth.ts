import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// לקוחות נכנסים עם טלפון + סיסמה. מאחורי הקלעים הטלפון הופך לכתובת "אימייל" פנימית
// שלא מקבלת מיילים אף פעם (הסיומת invalid. שמורה לכך), כדי שלא נצטרך SMS בתשלום.
const DOMAIN = 'phone.invalid';

export const normalizePhone = (p: string) => {
  let d = p.replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  return d;
};
export const isPhoneOk = (p: string) => /^0\d{8,9}$/.test(normalizePhone(p));
export const phoneEmail = (p: string) => `${normalizePhone(p)}@${DOMAIN}`;
export const isPhoneAccount = (email?: string | null) => !!email?.endsWith('@' + DOMAIN);
export const phoneFromEmail = (email: string) => email.split('@')[0];

export async function customerSignIn(phone: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: phoneEmail(phone), password });
  if (error) throw error;
}

export async function customerSignUp(name: string, phone: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email: phoneEmail(phone),
    password,
    options: { data: { full_name: name.trim(), phone: normalizePhone(phone) } },
  });
  if (error) throw error;
  // אם ב-Supabase עדיין מופעל "Confirm email" — אין חיבור מיידי
  if (!data.session) throw new Error('EMAIL_CONFIRM_ON');
}

// טופס אחד ללקוח חדש וללקוח חוזר: מנסים להירשם, ואם הטלפון כבר רשום — מתחברים עם הסיסמה
export async function customerSignUpOrIn(name: string, phone: string, password: string) {
  try {
    await customerSignUp(name, phone, password);
  } catch (e) {
    const msg = (e as { message?: string })?.message ?? '';
    if (!msg.includes('already registered')) throw e;
    try {
      await customerSignIn(phone, password);
    } catch {
      throw new Error('PHONE_TAKEN_WRONG_PASSWORD');
    }
  }
}

// ---------- כניסה עם שם + טלפון בלבד ----------
// כל מכשיר מקבל "מפתח" סודי ארוך שנשמר רק עליו ומשמש כסיסמה מאחורי הקלעים.
// אותו מכשיר — נכנס אוטומטית. מכשיר חדש למספר שכבר רשום — נכנס מיד (עדכון 015).
const KEY_NAME = 'customer-device-key';

export async function deviceKey(): Promise<string> {
  const saved = await AsyncStorage.getItem(KEY_NAME);
  if (saved && saved.length >= 20) return saved;
  const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(32);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  const key = Array.from(bytes, (b) => chars[b % chars.length]).join('');
  await AsyncStorage.setItem(KEY_NAME, key);
  return key;
}

/** נכנס עם המפתח של המכשיר הזה. true = הצליח */
export async function deviceSignIn(phone: string): Promise<boolean> {
  const { error } = await supabase.auth.signInWithPassword({ email: phoneEmail(phone), password: await deviceKey() });
  return !error;
}

/**
 * הרשמה / כניסה עם שם וטלפון.
 * 'ok' = מחובר. 'pending' = המספר רשום ממכשיר אחר — נשלחה בקשה לאישור המספרה.
 */
export async function customerEnter(slug: string, name: string, phone: string): Promise<'ok' | 'pending'> {
  const key = await deviceKey();
  try {
    await customerSignUp(name, phone, key);
    return 'ok';
  } catch (e) {
    const msg = (e as { message?: string })?.message ?? '';
    if (!msg.includes('already registered')) throw e;
  }
  if (await deviceSignIn(phone)) return 'ok';
  const { error } = await supabase.rpc('request_device_login', { p_slug: slug, p_name: name.trim(), p_phone: normalizePhone(phone), p_key: key });
  if (error) throw error;
  // מאז עדכון 015 המכשיר מאושר מיד — נכנסים
  if (await deviceSignIn(phone)) return 'ok';
  return 'pending';
}
