import { chooseShop } from './currentShop';
import { IS_MULTI, SHOP, toEmail } from './shop';
import type { Shop } from './supabase';
import { supabase } from './supabase';

// כניסת בעל עסק עם שם משתמש (או אימייל) וסיסמה. מחזיר לאן לנווט אחרי הכניסה.
export async function ownerSignIn(rawUsername: string, password: string): Promise<'/(barber)' | '/platform'> {
  // רווחים ואות גדולה שהמקלדת מוסיפה (למשל באייפד) לא יפילו את הכניסה
  const username = rawUsername.includes('@') ? rawUsername.trim() : rawUsername.trim().toLowerCase();
  let email = toEmail(username);
  if (IS_MULTI && !username.includes('@')) {
    const { data: e } = await supabase.rpc('owner_email', { p_username: username.trim() });
    email = (e as string | null) ?? `${username.trim().toLowerCase()}@torim.app`;
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (IS_MULTI) {
    const { data: admin } = await supabase.rpc('is_platform_admin');
    const { data: own } = await supabase.from('shops').select('*').eq('owner_id', data.user.id).maybeSingle();
    if (own) { await chooseShop(own as Shop); return '/(barber)'; }
    if (admin === true) return '/platform';
    await supabase.auth.signOut();
    throw new Error('אין למשתמש הזה עסק לניהול.');
  }
  // מוודאים שזה באמת הבעלים של המספרה הזו
  const { data: shop } = await supabase.from('shops').select('slug').eq('owner_id', data.user.id).maybeSingle();
  if (!shop || shop.slug !== SHOP.slug) {
    await supabase.auth.signOut();
    throw new Error('אין הרשאת ניהול למספרה הזו.');
  }
  return '/(barber)';
}

// שם משתמש של בעל עסק: לא אימייל ולא מספר טלפון (למשל demo)
export const looksLikeUsername = (s: string) => /^[a-z][a-z0-9._-]{1,}$/i.test(s.trim());
