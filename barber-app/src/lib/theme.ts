import { SHOP } from './shop';

// הצבעים של העסק. באפליקציה של עסק אחד — מקובץ ההגדרות שלו (shops/*.json).
// ב-Torim (כמה עסקים) — מתחלפים לפי העסק שהלקוח בחר (applyBrand).
const DEFAULTS = {
  bg: SHOP.backgroundColor || '#F6F4F0',
  primary: SHOP.primaryColor || '#111111',
  accent: SHOP.accentColor || '#C8A04A',
};

export const colors = {
  bg: DEFAULTS.bg,
  card: '#FFFFFF',
  text: '#1A1A1A',
  muted: '#6B6B6B',
  border: '#E4E0D8',
  primary: DEFAULTS.primary,
  primaryText: '#FFFFFF',
  accent: DEFAULTS.accent,
  danger: '#C0392B',
  success: '#2E7D32',
};
export const radius = 14;

let version = 0;
const okColor = (c?: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : null);

/** מחליף את צבעי האפליקציה (ריק = צבעי ברירת המחדל) */
export function applyBrand(b: { primary?: string | null; accent?: string | null; bg?: string | null }) {
  colors.primary = okColor(b.primary) ?? DEFAULTS.primary;
  colors.accent = okColor(b.accent) ?? DEFAULTS.accent;
  colors.bg = okColor(b.bg) ?? DEFAULTS.bg;
  version++;
}

/**
 * סגנונות שמתעדכנים כשהצבעים מתחלפים: עוטפים את StyleSheet.create בפונקציה,
 * למשל themed(() => StyleSheet.create(...)) — והשימוש (styles.x) נשאר אותו דבר.
 */
export function themed<T extends object>(make: () => T): T {
  let cache: T | null = null;
  let at = -1;
  const get = (): T => {
    if (!cache || at !== version) { cache = make(); at = version; }
    return cache;
  };
  return new Proxy({} as T, {
    get: (_t, p) => (get() as Record<string | symbol, unknown>)[p],
    has: (_t, p) => p in get(),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_t, p) => {
      const d = Reflect.getOwnPropertyDescriptor(get(), p);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}
