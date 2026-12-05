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
