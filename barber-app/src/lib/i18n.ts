// שפות. הקוד כתוב בעברית, והתרגום נעשה בזמן ההצגה: כל טקסט שמוצג (רכיב Text, placeholder,
// הודעות קופצות, כותרות) עובר דרך tr(), שמחפש אותו במילון של השפה שנבחרה.
// טקסט עם ערכים משתנים (למשל "נשארו 5 ימים") נמצא לפי תבנית: "נשארו {0} ימים".
// מחליפים שפה → האפליקציה נפתחת מחדש, כדי שגם הכיוון (ימין/שמאל) יתחלף.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { I18nManager, Platform } from 'react-native';
import ar from '../locales/ar.json';
import en from '../locales/en.json';
import fr from '../locales/fr.json';
import ru from '../locales/ru.json';
import { dateWords } from './dateWords';

export type Lang = 'he' | 'en' | 'ar' | 'ru' | 'fr';
export const LANGS: { id: Lang; label: string; flag: string }[] = [
  { id: 'he', label: 'עברית', flag: '🇮🇱' },
  { id: 'en', label: 'English', flag: '🇺🇸' },
  { id: 'ar', label: 'العربية', flag: '🇸🇦' },
  { id: 'ru', label: 'Русский', flag: '🇷🇺' },
  { id: 'fr', label: 'Français', flag: '🇫🇷' },
];
const DICTS: Record<Exclude<Lang, 'he'>, Record<string, string>> = { en, ar, ru, fr };
const KEY = 'torim-lang';
const RELOAD_KEY = 'torim-lang-reload';
export const rtlLang = (l: Lang) => l === 'he' || l === 'ar';
const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.id === x);

const webStorage = (): Storage | null => (Platform.OS === 'web' && typeof localStorage !== 'undefined' ? localStorage : null);

// בדפדפן השפה נקראת מיד (כדי שהכיוון יהיה נכון כבר בטעינה). באפליקציה — ב-initLang
let lang: Lang = (() => { const v = webStorage()?.getItem(KEY); return isLang(v) ? v : 'he'; })();

/** הכיוון של המסכים כבר עכשיו (לסגנונות): באפליקציה לפי מה שמוגדר בטלפון, בדפדפן לפי השפה */
export const RTL = Platform.OS === 'web' ? rtlLang(lang) : I18nManager.isRTL;
/** יישור טקסט לתחילת השורה (ימין בעברית/ערבית, שמאל באנגלית/רוסית/צרפתית) */
export const START: 'right' | 'left' = RTL ? 'right' : 'left';
export const END: 'right' | 'left' = RTL ? 'left' : 'right';

type Pattern = { re: RegExp; to: string };
let dict: Record<string, string> | null = null;
let patterns: Pattern[] = [];
const esc = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

function build(l: Lang) {
  dict = l === 'he' ? null : DICTS[l];
  patterns = [];
  if (!dict) return;
  for (const [k, v] of Object.entries(dict)) {
    if (!/\{\d\}/.test(k)) continue;
    const src = esc(k).replace(/\\?\{\d\\?\}/g, '([\\s\\S]*?)');
    try { patterns.push({ re: new RegExp(`^${src}$`), to: v }); } catch { /* תבנית לא תקינה — מדלגים */ }
  }
  // תבניות ארוכות קודם (יותר ספציפיות)
  patterns.sort((a, b) => b.re.source.length - a.re.source.length);
}
build(lang);

export const currentLang = () => lang;
export const locale = () => ({ he: 'he-IL', en: 'en-US', ar: 'ar', ru: 'ru-RU', fr: 'fr-FR' })[lang];

const HEB = /[֐-׿]/;

/** מתרגם טקסט בעברית לשפה שנבחרה (מה שלא נמצא במילון — נשאר כמו שהוא) */
export function tr(s: string): string {
  if (!dict || !s || !HEB.test(s)) return s;
  const lead = s.match(/^\s*/)![0];
  const trail = s.slice(lead.length).match(/\s*$/)![0];
  const core = s.slice(lead.length, s.length - trail.length).replace(/[ \t]+/g, ' ');
  const hit = dict[core];
  if (hit != null) return lead + hit + trail;
  for (const p of patterns) {
    const m = core.match(p.re);
    if (m) return lead + p.to.replace(/\{(\d)\}/g, (_x, n) => tr(m[Number(n) + 1] ?? '')) + trail;
  }
  // אחרון: בתאריכים ("8 דצמבר 2026") — מתרגמים מילים בודדות (שמות של אנשים ועסקים לא נוגעים)
  if (!/\d/.test(core)) return s;
  const words = dateWords(core, dict);
  if (words !== core) return lead + words + trail;
  return s;
}

/** טוען את השפה ששמורה במכשיר. מחזיר true אם צריך לפתוח את האפליקציה מחדש בגלל הכיוון */
export async function initLang(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') { document.documentElement.dir = rtlLang(lang) ? 'rtl' : 'ltr'; document.documentElement.lang = lang; }
    return;
  }
  const saved = await AsyncStorage.getItem(KEY);
  if (isLang(saved)) { lang = saved; build(lang); }
  const want = rtlLang(lang);
  if (I18nManager.isRTL !== want) {
    // מנסים פעם אחת להחליף כיוון (בגרסאות ישנות של האפליקציה הכיוון קבוע לימין — אז נשארים כך)
    if ((await AsyncStorage.getItem(RELOAD_KEY)) === lang) return;
    await AsyncStorage.setItem(RELOAD_KEY, lang);
    await restartWithDirection(want);
  }
}

async function restartWithDirection(rtl: boolean) {
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  try {
    const Updates = await import('expo-updates');
    await Updates.reloadAsync();
  } catch { /* במצב פיתוח — יתחלף בפתיחה הבאה */ }
}

/** בחירת שפה: נשמרת במכשיר והאפליקציה נפתחת מחדש */
export async function setLang(l: Lang) {
  if (l === lang) return;
  const web = webStorage();
  if (web) { web.setItem(KEY, l); window.location.reload(); return; }
  await AsyncStorage.setItem(KEY, l);
  await AsyncStorage.removeItem(RELOAD_KEY);
  lang = l; build(l);
  await restartWithDirection(rtlLang(l));
}
