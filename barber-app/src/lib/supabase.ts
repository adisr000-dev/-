import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isConfigured = Boolean(url && anonKey);

export const supabase = createClient(url || 'https://placeholder.supabase.co', anonKey || 'placeholder', {
  auth: {
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});

export type Profile = {
  id: string;
  role: 'customer' | 'barber';
  full_name: string | null;
  phone: string | null;
};

export type MyAppointment = {
  id: string;
  starts_at: string;
  ends_at: string;
  service_name: string;
  staff_name: string;
  status: 'booked' | 'cancelled';
  shop_name: string;
  shop_slug: string;
  shop_address: string | null;
  shop_phone: string | null;
  service_id: string | null;
  staff_id: string | null;
  price: number;
};

export type Shop = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
  about: string | null;
  instagram: string | null;
  whatsapp: string | null;
  logo_url: string | null;
  cover_url: string | null;
  bit_url?: string | null;
  close_on_holidays?: boolean;
  erev_close?: string | null;
  breaks_enabled?: boolean | null;
  no_shabbat_msgs?: boolean;
  history_days?: number | null;
  msg_day?: string;
  msg_hour?: string;
  notify_push?: boolean;
  notify_sms?: boolean;
  remind_day_channel?: 'push' | 'sms';
  remind_soon_channel?: 'push' | 'sms';
  remind_soon_min?: number;
  notify_whatsapp?: boolean;
  sms_quota?: number;
  sms_sender?: string | null;
  sms_sender_ok?: boolean;
  primary_color?: string | null;
  accent_color?: string | null;
  background_color?: string | null;
  features?: Record<string, unknown> | null;
  business_kind?: string | null;
  plan?: 'trial' | 'basic' | 'pro' | 'gold' | null;
  trial_ends_at?: string | null;
  paid_until?: string | null;
  sms_extra?: number;
};

/** בקשה של לקוח לשנות תור שבשעה הקרובה — מחכה לאישור בעל המספרה */
export type RescheduleRequest = {
  id: string;
  shop_id: string;
  appointment_id: string;
  customer_name: string;
  service_name: string;
  old_starts_at: string;
  new_starts_at: string;
  new_staff_id: string;
  new_staff_name: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
};

export type Staff = {
  id: string;
  shop_id: string;
  name: string;
  photo_url: string | null;
  active: boolean;
  sort: number;
};

export type GalleryImage = { id: string; shop_id: string; url: string; created_at: string };

export type BusySlot = { staff_id: string; starts_at: string; ends_at: string };

export type Service = {
  id: string;
  shop_id: string;
  name: string;
  duration_min: number;
  price: number;
  active: boolean;
  category: string | null;
};

/** מי מבצע איזה שירות. שירות בלי שורות = כל הצוות */
export type ServiceStaff = { shop_id: string; service_id: string; staff_id: string };

/** משך אישי של איש צוות לשירות. בלי שורה = משך השירות */
export type ServiceDuration = { shop_id: string; service_id: string; staff_id: string; duration_min: number };

/** שעות אישיות של איש צוות. בלי שורות = שעות המספרה */
export type StaffHours = {
  shop_id: string;
  staff_id: string;
  weekday: number;
  is_open: boolean;
  open_time: string;
  close_time: string;
};

export type WaitlistEntry = {
  id: string;
  shop_id: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  service_id: string | null;
  service_name: string;
  staff_id: string | null;
  from_date: string;
  to_date: string;
  note: string | null;
  status: 'waiting' | 'done';
  created_at: string;
};

/** לקוח במאגר של המספרה (מתוך shop_customer_list) */
export type ShopCustomer = {
  phone_key: string;
  name: string;
  phone: string;
  note: string;
  blocked: boolean;
  registered: boolean;
  created_at: string;
  visits: number;
  last_visit: string | null;
  next_visit: string | null;
};

export type Announcement = {
  id: string;
  shop_id: string;
  title: string;
  body: string;
  popup: boolean;
  push: boolean;
  active: boolean;
  created_at: string;
};

export type WorkingHours = {
  shop_id: string;
  weekday: number;
  is_open: boolean;
  open_time: string; // "09:00:00"
  close_time: string;
};

export type Appointment = {
  id: string;
  series_id?: string | null; // תור קבוע
  shop_id: string;
  service_id: string | null;
  service_name: string;
  staff_id: string;
  staff_name: string;
  customer_name: string;
  customer_phone: string;
  starts_at: string;
  ends_at: string;
  status: 'booked' | 'cancelled';
  kind: 'booking' | 'block';
  created_at?: string; // מתי התור נקבע
};

const ERRORS: Record<string, string> = {
  SLOT_TAKEN: 'השעה הזו נתפסה הרגע. בחרו שעה אחרת.',
  OUTSIDE_HOURS: 'השעה שנבחרה מחוץ לשעות הפעילות.',
  BREAK_TIME: 'בשעה הזו יש הפסקה. בחרו שעה אחרת.',
  IN_THE_PAST: 'אי אפשר לקבוע תור לשעה שעברה.',
  TOO_FAR: 'אפשר לקבוע תור עד 60 יום קדימה.',
  CANNOT_CANCEL: 'אי אפשר לבטל את התור הזה (אולי הוא כבר עבר).',
  STAFF_NOT_FOUND: 'איש הצוות לא נמצא.',
  SERVICE_NOT_FOUND: 'השירות לא נמצא.',
  STAFF_NOT_FOR_SERVICE: 'איש הצוות שנבחר לא מבצע את השירות הזה.',
  BAD_PHONE: 'נא למלא מספר טלפון תקין.',
  CUSTOMER_BLOCKED: 'אי אפשר לקבוע תור אונליין. נא לפנות למספרה.',
  NOT_ALLOWED: 'אין הרשאה לפעולה הזו.',
  OWNER_ACCOUNT: 'חשבון של בעל עסק לא נמחק מכאן. פנו לתמיכה.',
  TOO_MANY: 'יותר מדי ניסיונות. נסו שוב בעוד שעה או פנו למספרה.',
  NAME_TAKEN: 'כבר יש עסק עם השם הזה. הוסיפו משהו לשם (למשל עיר).',
  CODE_TAKEN: 'הקוד הזה כבר תפוס. בחרו קוד אחר.',
  USERNAME_TAKEN: 'שם המשתמש הזה כבר תפוס. בחרו שם משתמש אחר.',
  BAD_CODE: 'קוד העסק: 3–30 אותיות באנגלית קטנות, ספרות או מקף (למשל matan).',
  BAD_USERNAME: 'שם משתמש: 3–30 אותיות באנגלית, ספרות, נקודה או מקף.',
  BAD_NAME: 'נא למלא שם עסק.',
  WRONG_CODE: 'קוד האימות לא נכון או שפג תוקפו. אפשר לשלוח קוד חדש.',
  BAD_NEW_USERNAME: 'שם משתמש: 3–30 אותיות באנגלית קטנות, ספרות או מקף, ומתחיל באות (למשל dana-nails).',
  PHONE_TAKEN: 'כבר נפתח עסק עם המספר הזה. אפשר להיכנס עם שם המשתמש והסיסמה.',
  WAIT_MINUTE: 'רגע, קוד כבר נשלח. אפשר לבקש קוד חדש בעוד דקה.',
  SMS_NOT_READY: 'שליחת SMS עדיין לא מוכנה במערכת. נסו שוב מאוחר יותר.',
  SHOP_INACTIVE: 'העסק לא זמין כרגע לקביעת תורים אונליין. אפשר לפנות לעסק ישירות.',
  STORE_NOT_READY: 'הרכישה עדיין לא זמינה. נסו שוב אחרי עדכון האפליקציה.',
  PLAN_STAFF_LIMIT: 'הגעתם למספר אנשי הצוות במסלול שלכם. אפשר לשדרג מסלול במסך "המנוי שלי".',
  NEEDS_APPROVAL: 'התור בשעה הקרובה — השינוי צריך אישור של המספרה.',
  'appointments_staff_id_tstzrange_excl': 'השעה הזו כבר תפוסה אצל איש הצוות הזה.',
  'exclusion constraint': 'השעה הזו כבר תפוסה אצל איש הצוות הזה.',
  'appointments_customer_phone_check': 'נא למלא מספר טלפון תקין.',
  'appointments_customer_name_check': 'נא למלא שם (לפחות 2 אותיות).',
  EMAIL_CONFIRM_ON: 'ההרשמה עדיין לא הופעלה במערכת (צריך לכבות "Confirm email" ב-Supabase). פנו למספרה.',
  'confirmation email': 'ההרשמה עדיין לא הופעלה במערכת (צריך לכבות "Confirm email" ב-Supabase). פנו למספרה.',
  'invalid_email': 'ההרשמה עדיין לא הופעלה במערכת (צריך לכבות "Confirm email" ב-Supabase). פנו למספרה.',
  PHONE_TAKEN_WRONG_PASSWORD: 'המספר הזה כבר רשום, והסיסמה לא נכונה. שכחתם סיסמה? פנו למספרה.',
  'Password should be at least': 'הסיסמה צריכה להיות באורך 6 תווים לפחות.',
  'Invalid login credentials': 'הטלפון או הסיסמה לא נכונים.',
  'User already registered': 'המספר הזה כבר רשום. עברו ל"כניסה".',
  'duplicate key value violates unique constraint "shops_slug_key"': 'הכתובת הזו תפוסה. בחרו כתובת אחרת.',
};

export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  for (const key of Object.keys(ERRORS)) if (msg.includes(key)) return ERRORS[key];
  return 'משהו השתבש: ' + msg;
}

/** חיבור נפרד שלא שומר כניסה — כדי שהמנהל הראשי יפתח משתמש לבעל עסק בלי לצאת מהחשבון שלו */
export const makeDetachedClient = () =>
  createClient(url || 'https://placeholder.supabase.co', anonKey || 'placeholder', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'torim-detached' },
  });
