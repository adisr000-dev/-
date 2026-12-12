// סוגי עסקים לפתיחת עסק עצמאית. לכל סוג: אייקון, צבע, שירותים ושעות פתיחה מוכנים מראש.
// בעל העסק יכול לשנות הכל אחר כך — זו רק נקודת התחלה כדי שהעסק יהיה מוכן בדקה.

export type TemplateService = { name: string; duration: number; price: number };
export type TemplateHours = { weekday: number; open: boolean; start: string; end: string };
export type BusinessKind = { id: string; label: string; emoji: string; color: string; services: TemplateService[]; hours?: 'clinic' | 'fitness' };

const s = (name: string, duration: number, price: number): TemplateService => ({ name, duration, price });

export const BUSINESS_KINDS: BusinessKind[] = [
  { id: 'barber', label: 'מספרה', emoji: '💈', color: '#E53935', services: [s('תספורת גבר', 30, 70), s('תספורת + זקן', 45, 100), s('סידור זקן', 15, 40), s('תספורת ילד', 25, 50)] },
  { id: 'hair', label: 'עיצוב שיער', emoji: '✂️', color: '#8E24AA', services: [s('תספורת אישה', 45, 150), s('פן', 30, 90), s('צבע שורש', 90, 250), s('החלקה', 180, 800)] },
  { id: 'nails', label: 'בניית ציפורניים', emoji: '💅', color: '#D81B60', services: [s('בנייה', 120, 250), s('מילוי', 90, 180), s("לק ג'ל", 60, 120), s('הסרה', 30, 50)] },
  { id: 'manicure', label: 'מניקור פדיקור', emoji: '🦶', color: '#EC407A', services: [s('מניקור', 45, 80), s('פדיקור', 60, 120), s('מניקור + פדיקור', 100, 180)] },
  { id: 'cosmetics', label: 'קוסמטיקה', emoji: '🧴', color: '#00897B', services: [s('טיפול פנים', 60, 250), s('ניקוי עמוק', 90, 320), s('שעווה', 30, 80)] },
  { id: 'brows', label: 'גבות וריסים', emoji: '👁️', color: '#5E35B1', services: [s('עיצוב גבות', 20, 60), s('הרמת ריסים', 60, 200), s('הארכת ריסים', 120, 350)] },
  { id: 'makeup', label: 'איפור', emoji: '💄', color: '#C2185B', services: [s('איפור ערב', 60, 350), s('איפור כלה', 120, 1500), s('ניסיון איפור', 60, 300)] },
  { id: 'laser', label: 'הסרת שיער בלייזר', emoji: '✨', color: '#1E88E5', services: [s('אזור קטן', 15, 150), s('אזור בינוני', 30, 250), s('גוף מלא', 90, 800)] },
  { id: 'massage', label: 'עיסוי', emoji: '💆', color: '#6D4C41', services: [s('עיסוי שוודי', 60, 250), s('עיסוי רקמות עמוק', 60, 300), s('עיסוי 90 דקות', 90, 380)] },
  { id: 'pilates', label: 'פילאטיס / יוגה', emoji: '🧘', color: '#43A047', hours: 'fitness', services: [s('שיעור פרטי', 55, 200), s('שיעור זוגי', 55, 280), s('שיעור ניסיון', 55, 0)] },
  { id: 'trainer', label: 'מאמן כושר', emoji: '🏋️', color: '#F4511E', hours: 'fitness', services: [s('אימון אישי', 60, 200), s('אימון זוגי', 60, 280), s('בניית תוכנית אימון', 30, 150)] },
  { id: 'clinic', label: 'קליניקה / טיפול', emoji: '🩺', color: '#039BE5', hours: 'clinic', services: [s('פגישה ראשונה', 60, 350), s('פגישת המשך', 45, 300)] },
  { id: 'therapist', label: 'פסיכולוג / מטפל', emoji: '🧠', color: '#7E57C2', hours: 'clinic', services: [s('פגישה', 50, 400), s('פגישה זוגית', 60, 500)] },
  { id: 'dog', label: 'ספר כלבים', emoji: '🐶', color: '#FB8C00', services: [s('רחצה ותספורת – כלב קטן', 60, 150), s('רחצה ותספורת – כלב גדול', 90, 250), s('גזירת ציפורניים', 15, 40)] },
  { id: 'tutor', label: 'מורה פרטי', emoji: '📚', color: '#3949AB', hours: 'clinic', services: [s('שיעור 45 דקות', 45, 120), s('שיעור שעה', 60, 150)] },
  { id: 'photo', label: 'צלם', emoji: '📷', color: '#546E7A', services: [s('צילומי משפחה', 60, 600), s('צילומי תדמית', 45, 450)] },
  { id: 'tattoo', label: 'קעקועים', emoji: '🖋️', color: '#37474F', services: [s('קעקוע קטן', 60, 350), s('פגישת ייעוץ', 30, 0)] },
  { id: 'other', label: 'אחר', emoji: '⭐', color: '#607D8B', services: [s('פגישה', 30, 0), s('פגישה ארוכה', 60, 0)] },
];

/** שעות פתיחה לפי סוג (0 = ראשון ... 6 = שבת) */
export function kindHours(kind: BusinessKind | undefined): TemplateHours[] {
  const day = (weekday: number, open: boolean, start: string, end: string) => ({ weekday, open, start, end });
  if (kind?.hours === 'clinic') return [0, 1, 2, 3, 4].map((d) => day(d, true, '08:00', '18:00')).concat([day(5, false, '08:00', '13:00'), day(6, false, '09:00', '19:00')]);
  if (kind?.hours === 'fitness') return [0, 1, 2, 3, 4].map((d) => day(d, true, '07:00', '21:00')).concat([day(5, true, '07:00', '13:00'), day(6, false, '09:00', '19:00')]);
  return [0, 1, 2, 3, 4].map((d) => day(d, true, '09:00', '19:00')).concat([day(5, true, '08:00', '14:00'), day(6, false, '09:00', '19:00')]);
}

export function searchKinds(q: string): BusinessKind[] {
  const t = q.trim();
  return t ? BUSINESS_KINDS.filter((k) => k.label.includes(t)) : BUSINESS_KINDS;
}

/** ערכות צבעים מוכנות לעסק חדש */
export const THEMES = [
  { id: 'classic', label: 'קלאסי', primary: '#111111', accent: '#C8A04A', bg: '#F6F4F0' },
  { id: 'pink', label: 'ורוד', primary: '#D63384', accent: '#F48FB1', bg: '#FFF5F9' },
  { id: 'blue', label: 'כחול', primary: '#1565C0', accent: '#64B5F6', bg: '#F3F7FC' },
  { id: 'green', label: 'ירוק', primary: '#2E7D32', accent: '#81C784', bg: '#F4F9F4' },
  { id: 'purple', label: 'סגול', primary: '#6A1B9A', accent: '#BA68C8', bg: '#F8F4FB' },
  { id: 'wine', label: 'בורדו', primary: '#8E1B2C', accent: '#E0A96D', bg: '#FAF5F2' },
];

/** שם משתמש לעסק חדש: אותיות באנגלית קטנות, ספרות ומקף, מתחיל באות (משמש גם ככתובת העסק) */
export const isNewUsername = (u: string) => /^[a-z][a-z0-9-]{2,29}$/.test(u.trim().toLowerCase());
