// Torim: העסק שהלקוח בחר (נשמר במכשיר — בפעם הבאה האפליקציה נפתחת ישר עליו).
// באפליקציה של עסק אחד (לא multi) — אין מה לבחור, והכול נשאר כמו קודם.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { IS_MULTI, SHOP } from './shop';
import type { Shop } from './supabase';
import { applyBrand } from './theme';

const STORE = 'torim-current-shop';

type Saved = Pick<Shop, 'id' | 'slug' | 'name' | 'about' | 'instagram' | 'logo_url' | 'primary_color' | 'accent_color' | 'background_color'>;

let ready = !IS_MULTI;
let chosen = !IS_MULTI;
let version = 0;
const listeners = new Set<() => void>();
const notify = () => { version++; listeners.forEach((f) => f()); };

function apply(s: Saved) {
  SHOP.slug = s.slug;
  SHOP.name = s.name;
  SHOP.about = s.about ?? '';
  SHOP.instagram = s.instagram ?? '';
  applyBrand({ primary: s.primary_color, accent: s.accent_color, bg: s.background_color });
}

/** בפתיחת האפליקציה: טוען את העסק שנבחר בפעם הקודמת */
export async function initCurrentShop() {
  if (!IS_MULTI || ready) return;
  try {
    const raw = await AsyncStorage.getItem(STORE);
    if (raw) { apply(JSON.parse(raw) as Saved); chosen = true; }
  } catch { /* אין שמור — מסך בחירת עסק */ }
  ready = true;
  notify();
}

/** הלקוח (או בעל העסק) נכנס לעסק — האפליקציה מקבלת את השם, הצבעים והלוגו שלו */
export async function chooseShop(s: Shop) {
  if (!IS_MULTI) return;
  const saved: Saved = {
    id: s.id, slug: s.slug, name: s.name, about: s.about, instagram: s.instagram, logo_url: s.logo_url,
    primary_color: s.primary_color ?? null, accent_color: s.accent_color ?? null, background_color: s.background_color ?? null,
  };
  const same = chosen && SHOP.slug === s.slug && SHOP.name === s.name;
  apply(saved);
  chosen = true;
  await AsyncStorage.setItem(STORE, JSON.stringify(saved));
  if (!same) notify(); else version++;
}

/** "החלפת עסק" — חוזרים למסך החיפוש */
export async function clearShop() {
  if (!IS_MULTI) return;
  await AsyncStorage.removeItem(STORE);
  chosen = false;
  SHOP.slug = '';
  applyBrand({});
  notify();
}

export const hasShop = () => chosen;

/** מסכים שצריכים להתעדכן כשהעסק מתחלף */
export function useCurrentShop() {
  const [, set] = useState(version);
  useEffect(() => {
    const f = () => set(version);
    listeners.add(f);
    initCurrentShop();
    return () => { listeners.delete(f); };
  }, []);
  return { ready, chosen, version };
}

/** אפשרות שבעל העסק / המנהל הראשי הדליק או כיבה (ברירת מחדל: דולק) */
export const feature = (shop: { features?: Record<string, unknown> | null } | null | undefined, key: FeatureKey) =>
  shop?.features?.[key] !== false;

export type FeatureKey = 'bit' | 'reschedule' | 'waitlist' | 'assistant' | 'reminders';
export const FEATURES: { key: FeatureKey; label: string }[] = [
  { key: 'bit', label: 'תשלום בביט' },
  { key: 'reschedule', label: 'שינוי תור על ידי הלקוח' },
  { key: 'waitlist', label: 'רשימת המתנה' },
  { key: 'assistant', label: 'עוזר הצ׳אט למנהל' },
  { key: 'reminders', label: 'תזכורות ללקוחות (יום ושעה לפני)' },
];
