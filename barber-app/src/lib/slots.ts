// חישוב שעות פנויות לתור. פונקציות טהורות — נבדקות ב-slots.test.ts

export type Range = { start: Date; end: Date };
export type DayHours = { is_open: boolean; open_time: string; close_time: string };

export const SLOT_STEP_MIN = 15;

function atTime(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
}

/** כל שעות ההתחלה האפשריות ביום נתון לשירות באורך durationMin */
export function availableSlots(
  day: Date,
  hours: DayHours | undefined,
  durationMin: number,
  busy: Range[],
  now: Date = new Date(),
  stepMin: number = SLOT_STEP_MIN,
): Date[] {
  if (!hours || !hours.is_open) return [];
  const open = atTime(day, hours.open_time);
  const close = atTime(day, hours.close_time);
  const result: Date[] = [];
  for (let t = open.getTime(); t + durationMin * 60000 <= close.getTime(); t += stepMin * 60000) {
    const start = new Date(t);
    const end = new Date(t + durationMin * 60000);
    if (start <= now) continue;
    const clash = busy.some((b) => start < b.end && end > b.start);
    if (!clash) result.push(start);
  }
  return result;
}

export type StaffSlot = { start: Date; staffId: string };

/**
 * שעות פנויות לכמה אנשי צוות. מחזיר לכל שעה את איש הצוות הראשון שפנוי בה
 * (משמש גם ל"תמצא לי תור מהיר").
 */
export function availableSlotsForStaff(
  day: Date,
  hours: DayHours | undefined,
  durationMin: number,
  staffIds: string[],
  busy: (Range & { staffId: string })[],
  now: Date = new Date(),
): StaffSlot[] {
  const byTime = new Map<number, string>();
  for (const id of staffIds) {
    const mine = busy.filter((b) => b.staffId === id);
    for (const t of availableSlots(day, hours, durationMin, mine, now)) {
      if (!byTime.has(t.getTime())) byTime.set(t.getTime(), id);
    }
  }
  return [...byTime.entries()].sort((a, b) => a[0] - b[0]).map(([t, staffId]) => ({ start: new Date(t), staffId }));
}

/** הימים הקרובים (כולל היום) */
export function nextDays(count: number, from: Date = new Date()): Date[] {
  const base = new Date(from);
  base.setHours(0, 0, 0, 0);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    return d;
  });
}

export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const dayName = (weekday: number) => DAY_NAMES[weekday];

export const fmtTime = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// תאריך לועזי עם שם החודש: "5 בדצמבר"
export const fmtDate = (d: Date) => `${d.getDate()} ב${MONTHS[d.getMonth()]}`;

export function dayLabel(d: Date, today: Date = new Date()): string {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(today).getTime()) / 86400000);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  return `יום ${dayName(d.getDay())}`;
}

// ---------- לוח שבועי ----------

/** יום ראשון של השבוע שבו נמצא התאריך */
export function weekStart(d: Date): Date {
  const x = startOfDay(d);
  x.setDate(x.getDate() - x.getDay());
  return x;
}

/** 7 ימי השבוע (ראשון עד שבת) */
export const weekDays = (start: Date): Date[] => nextDays(7, start);

export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** טווח השעות שמוצג בלוח: מהפתיחה המוקדמת ביותר עד הסגירה המאוחרת ביותר בשבוע */
export function gridRange(hours: DayHours[], fallback: [number, number] = [9 * 60, 19 * 60]): [number, number] {
  const open = hours.filter((h) => h.is_open);
  if (open.length === 0) return fallback;
  return [Math.min(...open.map((h) => toMin(h.open_time))), Math.max(...open.map((h) => toMin(h.close_time)))];
}

export const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

export const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const monthName = (d: Date) => MONTHS[d.getMonth()];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

// ---------- צוות: מי מבצע מה, ובאילו שעות ----------

type StaffHoursRow = DayHours & { staff_id: string; weekday: number };
type ShopHoursRow = DayHours & { weekday: number };

/** השעות של איש צוות ביום מסוים: האישיות אם הוגדרו לו, אחרת של המספרה */
export function hoursForStaff(staffId: string, weekday: number, staffHours: StaffHoursRow[], shopHours: ShopHoursRow[]): DayHours | undefined {
  const own = staffHours.filter((h) => h.staff_id === staffId);
  if (own.length) return own.find((h) => h.weekday === weekday) ?? { is_open: false, open_time: '00:00', close_time: '00:00' };
  return shopHours.find((h) => h.weekday === weekday);
}

/**
 * אנשי הצוות שמבצעים שירות.
 * שירות ששויכו לו אנשי צוות → רק הם.
 * שירות בלי שיוך → אנשי הצוות ה"כלליים" (שלא שויכו לאף שירות). מי ששויך לשירותים מסוימים
 * (למשל נופר ללייזר) מבצע רק אותם. אם אין אף איש צוות כללי → כולם.
 * (אותו כלל בדיוק נאכף בשרת, בפונקציה book_appointment)
 */
export function staffForService<T extends { id: string }>(serviceId: string, team: T[], links: { service_id: string; staff_id: string }[]): T[] {
  const ids = links.filter((l) => l.service_id === serviceId).map((l) => l.staff_id);
  if (ids.length) return team.filter((t) => ids.includes(t.id));
  const general = team.filter((t) => !links.some((l) => l.staff_id === t.id));
  return general.length ? general : team;
}

/** שעות פנויות כשלכל איש צוות יש שעות משלו. מחזיר לכל שעה את הראשון שפנוי בה */
export function availableSlotsByStaffHours(
  day: Date,
  staff: { id: string; hours: DayHours | undefined; duration?: number; step?: number }[],
  durationMin: number,
  busy: (Range & { staffId: string })[],
  now: Date = new Date(),
): StaffSlot[] {
  const byTime = new Map<number, string>();
  for (const s of staff) {
    const mine = busy.filter((b) => b.staffId === s.id);
    for (const t of availableSlots(day, s.hours, s.duration ?? durationMin, mine, now, s.step)) {
      if (!byTime.has(t.getTime())) byTime.set(t.getTime(), s.id);
    }
  }
  return [...byTime.entries()].sort((a, b) => a[0] - b[0]).map(([t, staffId]) => ({ start: new Date(t), staffId }));
}

/** משך השירות אצל איש צוות מסוים: זמן אישי אם הוגדר, אחרת משך השירות */
export function durationFor(
  service: { id: string; duration_min: number },
  staffId: string | null | undefined,
  durations: { service_id: string; staff_id: string; duration_min: number }[],
): number {
  return durations.find((d) => d.service_id === service.id && d.staff_id === staffId)?.duration_min ?? service.duration_min;
}

/**
 * הקפיצות ביומן של איש צוות: לפי הזמן של השירותים שהוא מבצע (הקצר מביניהם).
 * למשל בר — תספורת 20 דקות → 9:00, 9:20, 9:40. נופר — לייזר 30 דקות → 9:00, 9:30.
 * זמן אישי (מסך שירותים) גובר על משך השירות. בלי שירותים — כל רבע שעה.
 */
export function staffStep(
  staffId: string | null | undefined,
  services: { id: string; duration_min: number }[],
  links: { service_id: string; staff_id: string }[],
  durations: { service_id: string; staff_id: string; duration_min: number }[],
  team: { id: string }[],
): number {
  if (!staffId) return SLOT_STEP_MIN;
  const mine = services
    .filter((sv) => staffForService(sv.id, team, links).some((t) => t.id === staffId))
    .map((sv) => durationFor(sv, staffId, durations));
  if (!mine.length) return SLOT_STEP_MIN;
  return Math.min(60, Math.max(5, Math.min(...mine)));
}

/** טווח הזמנים של שירות בין אנשי הצוות, לתצוגה: "15–20" או "30" */
export function durationRange(
  service: { id: string; duration_min: number },
  staffIds: string[],
  durations: { service_id: string; staff_id: string; duration_min: number }[],
): string {
  const all = staffIds.length ? staffIds.map((id) => durationFor(service, id, durations)) : [service.duration_min];
  const a = Math.min(...all), b = Math.max(...all);
  return a === b ? String(a) : `${a}–${b}`;
}

/** איחוד שעות של כמה אנשי צוות ליום אחד (לצביעת הלוח): מהפתיחה המוקדמת ועד הסגירה המאוחרת */
export function mergeHours(list: (DayHours | undefined)[]): DayHours {
  const open = list.filter((h): h is DayHours => !!h?.is_open);
  if (!open.length) return { is_open: false, open_time: '00:00', close_time: '00:00' };
  const a = Math.min(...open.map((h) => toMin(h.open_time)));
  const b = Math.max(...open.map((h) => toMin(h.close_time)));
  return { is_open: true, open_time: fmtMin(a), close_time: fmtMin(b) };
}

// תאריך מקומי בפורמט YYYY-MM-DD (לעמודות date במסד הנתונים)
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
