// זמני הפסקות: טווחים קבועים בימים מסוימים, שבהם לא קובעים תורים. פונקציות טהורות — נבדקות ב-breaks.test.ts
import type { Range } from './slots';

// (בלי import של ערכים, כדי שהבדיקות ירוצו ב-node בלי בנייה)
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

export type ShopBreak = { id?: string; start_time: string; end_time: string; days: number[] };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** הפסקות פעילות ביום בשבוע (0 = ראשון), בדקות מתחילת היום */
export function breaksOn(weekday: number, breaks: ShopBreak[], enabled: boolean | null | undefined): [number, number][] {
  if (!enabled) return [];
  return breaks
    .filter((b) => b.days.includes(weekday))
    .map((b) => [toMin(b.start_time.slice(0, 5)), toMin(b.end_time.slice(0, 5))] as [number, number])
    .filter(([a, z]) => z > a);
}

/** האם הדקה m ביום הזה נמצאת בתוך הפסקה (לצביעת היומן) */
export const inBreak = (weekday: number, m: number, breaks: ShopBreak[], enabled: boolean | null | undefined) =>
  breaksOn(weekday, breaks, enabled).some(([a, z]) => m >= a && m < z);

/** ההפסקות של יום מסוים כטווחי זמן "תפוסים" לכל אחד מאנשי הצוות */
export function breakBusy(day: Date, staffIds: string[], breaks: ShopBreak[], enabled: boolean | null | undefined): (Range & { staffId: string })[] {
  const d0 = startOfDay(day);
  const ranges = breaksOn(day.getDay(), breaks, enabled).map(([a, z]) => ({
    start: new Date(d0.getTime() + a * 60000),
    end: new Date(d0.getTime() + z * 60000),
  }));
  return staffIds.flatMap((staffId) => ranges.map((r) => ({ ...r, staffId })));
}

/** הודעת שגיאה אם יש הפסקה לא תקינה, אחרת null */
export function breaksError(breaks: ShopBreak[]): string | null {
  for (const [i, b] of breaks.entries()) {
    const n = breaks.length > 1 ? ` ${i + 1}` : '';
    if (!TIME_RE.test(b.start_time) || !TIME_RE.test(b.end_time)) return `בדקו את השעות בהפסקה${n} (פורמט 12:30).`;
    if (b.end_time <= b.start_time) return `בהפסקה${n} שעת הסיום צריכה להיות אחרי שעת ההתחלה.`;
    if (!b.days.length) return `בהפסקה${n} לא נבחר אף יום.`;
  }
  return null;
}

/** "12:30–13:00" */
export const breakLabel = (b: ShopBreak) => `${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)}`;

export const defaultBreak = (): ShopBreak => ({ start_time: '13:00', end_time: '13:30', days: [...ALL_DAYS] });

