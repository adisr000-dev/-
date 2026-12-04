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
  shop_name: string;
  shop_slug: string;
  shop_address: string | null;
  shop_phone: string | null;
};

export type Shop = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
};

export type Service = {
  id: string;
  shop_id: string;
  name: string;
  duration_min: number;
  price: number;
  active: boolean;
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
  shop_id: string;
  service_id: string | null;
  service_name: string;
  customer_name: string;
  customer_phone: string;
  starts_at: string;
  ends_at: string;
  status: 'booked' | 'cancelled';
};

const ERRORS: Record<string, string> = {
  SLOT_TAKEN: 'השעה הזו נתפסה הרגע. בחרו שעה אחרת.',
  OUTSIDE_HOURS: 'השעה שנבחרה מחוץ לשעות הפעילות.',
  IN_THE_PAST: 'אי אפשר לקבוע תור לשעה שעברה.',
  TOO_FAR: 'אפשר לקבוע תור עד 60 יום קדימה.',
  CANNOT_CANCEL: 'אי אפשר לבטל את התור הזה (אולי הוא כבר עבר).',
  SERVICE_NOT_FOUND: 'השירות לא נמצא.',
  'Invalid login credentials': 'אימייל או סיסמה שגויים.',
  'User already registered': 'המשתמש כבר קיים. נסו להתחבר.',
  'duplicate key value violates unique constraint "shops_slug_key"': 'הכתובת הזו תפוסה. בחרו כתובת אחרת.',
};

export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  for (const key of Object.keys(ERRORS)) if (msg.includes(key)) return ERRORS[key];
  return 'משהו השתבש: ' + msg;
}
