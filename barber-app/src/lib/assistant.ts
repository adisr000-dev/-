// עוזר הפקודות של בעל המספרה — מבין משפטים פשוטים בעברית ומתרגם אותם לפעולה.
// בלי בינה מלאכותית ובלי עלות: חוקים קבועים. הקובץ לא ניגש למסד הנתונים —
// הוא רק מחזיר "תוכנית" שהמסך מציג לאישור ואז מבצע.

import type { Appointment, Service, ServiceDuration, ServiceStaff, Staff, StaffHours, WorkingHours } from './supabase';

export type Person = { name: string; phone: string };

export type Ctx = {
  now: Date;
  team: Staff[];
  services: Service[];
  links: ServiceStaff[];
  durs: ServiceDuration[];
  hours: WorkingHours[];
  staffHours: StaffHours[];
  appts: Appointment[]; // תורים קבועים מהיום והלאה
  customers: Person[];
};

export type Plan =
  | { kind: 'reply'; text: string }
  | { kind: 'hours'; staffId: string | null; days: number[]; open: boolean; from: string; to: string; summary: string }
  | { kind: 'duration'; serviceId: string; staffId: string | null; minutes: number; summary: string }
  | { kind: 'price'; serviceId: string; price: number; summary: string }
  | { kind: 'cancel'; appt: Appointment; summary: string }
  | { kind: 'move'; appt: Appointment; start: Date; staffId: string; summary: string }
  | { kind: 'swap'; a: Appointment; b: Appointment; summary: string }
  | { kind: 'replace'; appt: Appointment; name: string; phone: string; summary: string }
  | { kind: 'book'; start: Date; minutes: number; staffId: string; serviceId: string; name: string; phone: string; summary: string }
  | { kind: 'block'; date: Date; staffIds: string[]; from: string; to: string; summary: string };

export const EXAMPLES = [
  'מה התורים היום?',
  'תבטל את התור של עדי סרוסי',
  'תזיז את התור של עדי למחר ב-12:00',
  'תחליף את התור של עדי עם התור של יוסי',
  'תקבע תור לעדי מחר ב-10 אצל בר',
  'שעות עבודה ביום שני 8:00-19:00',
  'יום שישי סגור',
  'תשנה את התספורת של בר לחצי שעה',
  'מחיר תספורת 60 ש"ח',
  'תחסום מחר 12-14 אצל מתן',
];

export const HELP =
  'אני עוזר הפקודות של המספרה. אפשר לכתוב לי למשל:\n\n' +
  EXAMPLES.map((e) => '• ' + e).join('\n') +
  '\n\nלפני כל שינוי אני מראה מה אעשה ומחכה לאישור שלך.';

// ---------- עזרי טקסט ----------

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DAY_LETTER = 'אבגדהוש';
const PREF = 'ובהלמשכ';
const pad = (n: number) => String(n).padStart(2, '0');
export const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const sameDay = (a: Date, b: Date) => dayStart(a).getTime() === dayStart(b).getTime();
const digits = (p: string) => p.replace(/\D/g, '').replace(/^972/, '0');

export function norm(s: string): string {
  return s
    .replace(/[֑-ׇ]/g, '')
    .replace(/[׳`’‘]/g, "'")
    .replace(/[״“”]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const tokenize = (s: string) => norm(s).match(/[א-תa-z0-9]+/g) ?? [];

/** צורות של מילה בלי אותיות שימוש: "לבר" → "בר", "והתספורת" → "תספורת" */
function variants(tok: string): string[] {
  const out = [tok];
  if (tok.length > 2 && PREF.includes(tok[0])) out.push(tok.slice(1));
  if (tok.length > 3 && PREF.includes(tok[0]) && PREF.includes(tok[1])) out.push(tok.slice(2));
  return out;
}

const has = (toks: string[], words: string[]) => toks.some((t) => variants(t).some((v) => words.includes(v)));

/** מילה בטקסט מול מילה בשם: "לבר" = "בר", "לייזר" = "בלייזר" */
function same(tok: string, word: string): boolean {
  const tv = variants(tok);
  if (tv.includes(word)) return true;
  const w = word.length >= 5 && PREF.includes(word[0]) ? word.slice(1) : null; // רק במילים ארוכות, כדי ש"משה" לא יהפוך ל"שה"
  return !!w && tv.includes(w);
}

/** איפה מופיע הצירוף (כמה מילים ברצף) בטקסט. -1 אם לא */
function findPhrase(words: string[], toks: string[], used: Set<number>): number {
  if (!words.length) return -1;
  for (let i = 0; i + words.length <= toks.length; i++) {
    let ok = true;
    for (let j = 0; j < words.length && ok; j++) ok = !used.has(i + j) && same(toks[i + j], words[j]);
    if (ok) return i;
  }
  return -1;
}

export function fmtTime(d: Date) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function fmtDay(d: Date, now: Date): string {
  if (sameDay(d, now)) return 'היום';
  if (sameDay(d, addDays(now, 1))) return 'מחר';
  return `יום ${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
}
const fmtWhen = (d: Date, now: Date) => `${fmtDay(d, now)} ב-${fmtTime(d)}`;
const apptLine = (a: Appointment, now: Date) =>
  `${a.customer_name} — ${a.service_name}, ${fmtWhen(new Date(a.starts_at), now)} אצל ${a.staff_name}`;

// ---------- זיהוי פרטים מתוך המשפט ----------

const W = {
  help: ['עזרה', 'help', 'עזור', 'פקודות'],
  cancel: ['בטל', 'תבטל', 'לבטל', 'ביטול', 'תמחק', 'מחק', 'למחוק', 'מחיקת'],
  swap: ['תחליף', 'החלף', 'להחליף', 'החלפה', 'החלפת'],
  move: ['תזיז', 'הזז', 'להזיז', 'תעביר', 'העבר', 'להעביר', 'תדחה', 'דחה', 'לדחות', 'תקדים', 'הקדם', 'להקדים'],
  change: ['תשנה', 'שנה', 'לשנות', 'שינוי', 'תעדכן', 'עדכן', 'לעדכן'],
  book: ['תקבע', 'קבע', 'לקבוע', 'תרשום', 'רשום', 'לרשום', 'תזמין', 'הזמן', 'להזמין', 'תוסיף', 'הוסף', 'להוסיף'],
  block: ['תחסום', 'חסום', 'לחסום', 'חסימה', 'חופש', 'חופשה'],
  closed: ['סגור', 'סגורה', 'סגורים', 'סגירה'],
  list: ['תורים', 'תור', 'יומן', 'לוז', 'הבא'],
  ask: ['מה', 'מי', 'תראה', 'הראה', 'תציג', 'הצג', 'כמה', 'רשימה', 'רשימת', 'יש'],
  price: ['מחיר', 'עולה', 'שקל', 'שקלים', 'שח'],
  hoursWord: ['שעות', 'פתיחה', 'עבודה'],
};
const STOP = new Set([
  'את', 'של', 'עם', 'לי', 'תור', 'התור', 'לתור', 'התורים', 'לקוח', 'לקוחה', 'אחר', 'אחרת', 'חדש', 'בשם', 'אצל', 'בשעה', 'שעה',
  'היום', 'מחר', 'מחרתיים', 'יום', 'ביום', 'בין', 'עד', 'גם', 'בבקשה', 'ל', 'ב', 'מ', 'שם', 'טלפון', 'עבור', 'אותו', 'אותה', 'כל',
  ...Object.values(W).flat(),
]);

function dayOfToken(tok: string, prev: string | undefined): number {
  for (const v of variants(tok)) { const i = DAYS.indexOf(v); if (i >= 0) return i; }
  // "יום ב'" — האות נשמרת כמילה בת אות אחת אחרי "יום"
  if (tok.length === 1 && prev && variants(prev).includes('יום')) { const i = DAY_LETTER.indexOf(tok); if (i >= 0 && i < 7) return i; }
  return -1;
}

/** ימים בשבוע שמוזכרים (לשעות העבודה). תומך גם ב"ראשון עד חמישי" ו"כל יום" */
function parseWeekdays(text: string, toks: string[], used: Set<number>, ctx: Ctx): number[] {
  const n = norm(text);
  const dayRe = `[${PREF}]{0,2}(${DAYS.join('|')})`;
  const range = n.match(new RegExp(`${dayRe}\\s*(?:-|–|עד)\\s*(?:יום\\s*)?${dayRe}`));
  const letters = n.match(/(?:^|[^א-ת])([א-ו])'?\s*(?:-|–|עד)\s*([א-ו])'/);
  const span = (a: number, b: number) => { const out: number[] = []; for (let d = a; ; d = (d + 1) % 7) { out.push(d); if (d === b || out.length > 7) break; } return out; };
  if (range) return span(DAYS.indexOf(range[1]), DAYS.indexOf(range[2]));
  if (letters) return span(DAY_LETTER.indexOf(letters[1]), DAY_LETTER.indexOf(letters[2]));
  if (/כל (ה)?(יום|ימים|שבוע)/.test(n)) {
    const open = ctx.hours.filter((h) => h.is_open).map((h) => h.weekday).sort();
    return open.length ? open : [0, 1, 2, 3, 4, 5];
  }
  const out: number[] = [];
  toks.forEach((t, i) => { if (used.has(i)) return; const d = dayOfToken(t, toks[i - 1]); if (d >= 0 && !out.includes(d)) out.push(d); });
  return out;
}

/** תאריך אחד: היום / מחר / מחרתיים / יום בשבוע / 12/3 */
function parseDate(text: string, toks: string[], used: Set<number>, now: Date): Date | null {
  const n = norm(text);
  const num = n.match(/(?:^|[^\d:.])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d:])/);
  if (num) {
    const d = +num[1], m = +num[2];
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      let y = num[3] ? +num[3] : now.getFullYear();
      if (y < 100) y += 2000;
      let res = new Date(y, m - 1, d);
      if (!num[3] && res < dayStart(now)) res = new Date(y + 1, m - 1, d);
      return res;
    }
  }
  for (let i = 0; i < toks.length; i++) {
    if (used.has(i)) continue;
    const v = variants(toks[i]);
    if (v.includes('היום')) return dayStart(now);
    if (v.includes('מחרתיים')) return dayStart(addDays(now, 2));
    if (v.includes('מחר')) return dayStart(addDays(now, 1));
  }
  for (let i = 0; i < toks.length; i++) {
    if (used.has(i)) continue;
    const d = dayOfToken(toks[i], toks[i - 1]);
    if (d >= 0) {
      let delta = (d - now.getDay() + 7) % 7;
      if (/(שבוע הבא|בשבוע הבא)/.test(n) && delta === 0) delta = 7;
      return dayStart(addDays(now, delta));
    }
  }
  return null;
}

/** שעה אחת: 10:30, ב-10, בשעה 9. שעה 1–7 בלי דקות = אחר הצהריים */
function parseTime(text: string): number | null {
  const n = norm(text).replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, ' ');
  const full = n.match(/(?:^|[^\d/])(\d{1,2})[:.](\d{2})(?!\d)/);
  if (full) {
    const h = +full[1], m = +full[2];
    if (h < 24 && m < 60) return h * 60 + m;
  }
  const bare = n.match(/(?:בשעה|שעה|ב-?|ל-?)\s?(\d{1,2})(?![\d:./])(?!\s*(?:דק|ד'|שעות|ש"ח|שח|שקל|₪|תורים))/);
  if (bare) {
    let h = +bare[1];
    if (h > 23) return null;
    if (h >= 1 && h <= 7) h += 12;
    return h * 60;
  }
  return null;
}

/** טווח שעות: 8:00-19:00, מ-9 עד 17, בין 12 ל-14 */
function parseRange(text: string): [number, number] | null {
  const n = norm(text).replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, ' ');
  const m = n.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|עד|ל-?|ול-?)\s*(\d{1,2})(?:[:.](\d{2}))?(?![\d/])/);
  if (!m) return null;
  const a = +m[1] * 60 + (m[2] ? +m[2] : 0);
  let b = +m[3] * 60 + (m[4] ? +m[4] : 0);
  if (+m[1] > 23 || +m[3] > 24 || (m[2] && +m[2] > 59) || (m[4] && +m[4] > 59)) return null;
  if (b <= a && b + 12 * 60 > a && +m[3] <= 12) b += 12 * 60; // "9-7" = 9:00 עד 19:00
  if (b <= a) return null;
  return [a, Math.min(b, 24 * 60 - 1)];
}

/** משך: 30 דקות / חצי שעה / שעה וחצי / שעתיים. אם יש כמה — האחרון ("מ-20 דקות לחצי שעה" → 30) */
export function parseDuration(text: string): number | null {
  const n = norm(text);
  const found: { at: number; end: number; min: number }[] = [];
  const add = (re: RegExp, f: (m: RegExpExecArray) => number) => {
    const g = new RegExp(re.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(n))) found.push({ at: m.index, end: m.index + m[0].length, min: f(m) });
  };
  add(/(\d{1,3})\s*(?:דקות|דק'|דקה|דק|ד'|min)/, (m) => +m[1]);
  add(/(\d)\s*שעות/, (m) => +m[1] * 60);
  add(/שעה וחצי/, () => 90);
  add(/שעה ורבע/, () => 75);
  add(/שעתיים/, () => 120);
  add(/שלושת רבעי שעה/, () => 45);
  add(/רבע שעה/, () => 15);
  add(/חצי(?: שעה| שנה)?/, () => 30); // "חצי שנה" — טעות הקלדה נפוצה של "חצי שעה"
  add(/(?:^|\s)[לב]?-?שעה(?! ו| \d|\s*\d)(?!\s*(?:עבודה|פתיחה))/, () => 60);
  if (!found.length) return null;
  // ביטוי שנמצא בתוך ביטוי ארוך יותר ("חצי" בתוך "שעה וחצי") לא נספר. מבין השאר — האחרון במשפט
  const outer = found.filter((f) => !found.some((g) => g !== f && g.at <= f.at && g.end >= f.end && g.end - g.at > f.end - f.at));
  outer.sort((a, b) => a.at - b.at);
  return outer[outer.length - 1].min;
}

function parsePrice(text: string): number | null {
  const n = norm(text);
  const m = n.match(/(\d{1,5})(?:\.\d{1,2})?\s*(?:₪|ש"ח|שח|שקל)/) ?? n.match(/(?:מחיר|עולה|ב-?|ל-?)\s?(\d{1,5})(?!\d|\s*(?:דק|ד'))/);
  return m ? +m[1] : null;
}

function parsePhone(text: string): string | null {
  const m = text.match(/(?:\+?972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}/);
  return m ? m[0].replace(/[\s-]/g, '').replace(/^\+?972/, '0') : null;
}

// ---------- זיהוי אנשים ושירותים ----------

type Hit<T> = { item: T; at: number; len: number; score: number };

function matchName<T>(items: T[], name: (t: T) => string, toks: string[], used: Set<number>): Hit<T>[] {
  const hits: Hit<T>[] = [];
  for (const item of items) {
    const words = tokenize(name(item));
    if (!words.length) continue;
    const full = findPhrase(words, toks, used);
    if (full >= 0) { hits.push({ item, at: full, len: words.length, score: 100 + words.length }); continue; }
    const head = words[0] ?? "";
    if (words.length > 1 && head.length >= 2) {
      const first = findPhrase([head], toks, used);
      if (first >= 0) hits.push({ item, at: first, len: 1, score: 10 });
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.at - b.at);
}

type Client = { key: string; name: string; phone: string; appts: Appointment[] };

function clients(ctx: Ctx): Client[] {
  const map = new Map<string, Client>();
  const future = ctx.appts
    .filter((a) => a.kind === 'booking' && a.status === 'booked' && new Date(a.ends_at) > ctx.now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  for (const a of future) {
    const key = digits(a.customer_phone) || 'name:' + a.customer_name;
    const c = map.get(key) ?? { key, name: a.customer_name, phone: a.customer_phone, appts: [] };
    c.appts.push(a);
    map.set(key, c);
  }
  for (const p of ctx.customers) {
    const key = digits(p.phone);
    if (key && !map.has(key)) map.set(key, { key, name: p.name, phone: p.phone, appts: [] });
  }
  return [...map.values()];
}

/** הלקוחות שמוזכרים במשפט, לפי הסדר שבו הם כתובים. כל איבר = מקום אחד במשפט (ייתכנו כמה לקוחות מתאימים) */
function clientGroups(toks: string[], used: Set<number>, ctx: Ctx, needAppt: boolean): Hit<Client>[][] {
  const hits = matchName(clients(ctx), (c) => c.name, toks, used);
  const byAt = new Map<number, Hit<Client>[]>();
  for (const h of hits) byAt.set(h.at, [...(byAt.get(h.at) ?? []), h]);
  const groups = [...byAt.values()].map((g) => {
    const best = Math.max(...g.map((h) => h.score));
    let top = g.filter((h) => h.score === best);
    if (needAppt && top.some((h) => h.item.appts.length)) top = top.filter((h) => h.item.appts.length);
    return top;
  });
  // מקום שמכוסה כבר ע"י שם מלא ארוך יותר לא נספר שוב
  groups.sort((a, b) => a[0].at - b[0].at);
  const out: Hit<Client>[][] = [];
  let end = -1;
  for (const g of groups) {
    if (g[0].at < end) continue;
    out.push(g);
    end = g[0].at + Math.max(...g.map((h) => h.len));
  }
  return out;
}

const markUsed = (used: Set<number>, h: { at: number; len: number }) => { for (let i = 0; i < h.len; i++) used.add(h.at + i); };

function whichOf(group: Hit<Client>[]): Client | string {
  const uniq = new Map(group.map((h) => [h.item.key, h.item]));
  if (uniq.size === 1) return group[0].item;
  const names = [...uniq.values()].slice(0, 5).map((c) => `• ${c.name} (${c.phone})`).join('\n');
  return `יש כמה לקוחות שמתאימים:\n${names}\nכתוב את השם המלא.`;
}

function findStaff(toks: string[], used: Set<number>, ctx: Ctx): Hit<Staff> | null {
  const hits = matchName(ctx.team.filter((t) => t.active), (t) => t.name, toks, used);
  // שם פרטי של איש צוות (בדרך כלל מילה אחת, למשל "בר") — מתאים גם כשהשם שלו מילה אחת
  return hits[0] ?? null;
}

function findService(toks: string[], used: Set<number>, ctx: Ctx): Service | null {
  let best: { s: Service; score: number; words: number } | null = null;
  for (const s of ctx.services.filter((x) => x.active)) {
    const words = tokenize(s.name).filter((w) => w.length >= 3);
    const score = words.filter((w) => findPhrase([w], toks, used) >= 0).length;
    if (score > 0 && (!best || score > best.score || (score === best.score && words.length < best.words))) best = { s, score, words: words.length };
  }
  return best?.s ?? null;
}

const doers = (serviceId: string, ctx: Ctx) => {
  const active = ctx.team.filter((t) => t.active);
  const linked = ctx.links.filter((l) => l.service_id === serviceId).map((l) => l.staff_id);
  if (linked.length) return active.filter((t) => linked.includes(t.id));
  const anyLinks = new Set(ctx.links.map((l) => l.staff_id));
  const general = active.filter((t) => !anyLinks.has(t.id));
  return general.length ? general : active;
};
const durFor = (s: Service, staffId: string, ctx: Ctx) =>
  ctx.durs.find((d) => d.service_id === s.id && d.staff_id === staffId)?.duration_min ?? s.duration_min;

/** שעות העבודה של איש צוות ביום מסוים (שעות אישיות אם הוגדרו, אחרת שעות המספרה) */
export function dayHours(staffId: string, weekday: number, ctx: Pick<Ctx, 'hours' | 'staffHours'>) {
  const own = ctx.staffHours.filter((h) => h.staff_id === staffId);
  return (own.length ? own : ctx.hours).find((h) => h.weekday === weekday);
}

/** שם לקוח חדש מתוך המילים שנשארו במשפט (אחרי שהוצאנו פעלים, ספר, שירות ותאריכים) */
function leftoverName(toks: string[], used: Set<number>): string {
  const words: string[] = [];
  toks.forEach((t, i) => {
    if (used.has(i) || /\d/.test(t) || t.length < 2) return;
    if (variants(t).some((v) => STOP.has(v) || DAYS.includes(v))) return;
    words.push(t.length > 2 && 'לש'.includes(t[0]) && words.length === 0 ? t.slice(1) : t);
  });
  return words.slice(0, 3).join(' ');
}

// ---------- הפענוח עצמו ----------

const say = (text: string): Plan => ({ kind: 'reply', text });
const NOT_UNDERSTOOD = 'לא הבנתי 🙂 נסה לכתוב בפשטות, למשל:\n• ' + EXAMPLES.slice(0, 6).join('\n• ') + '\n\nכתוב "עזרה" לכל האפשרויות.';

export function parse(text: string, ctx: Ctx): Plan {
  const raw = text.trim();
  if (!raw) return say(HELP);
  const toks = tokenize(raw);
  const used = new Set<number>();
  const now = ctx.now;
  const is = (k: keyof typeof W) => has(toks, W[k]);

  if (is('help') || /מה (אתה|את) (יודע|יכול)|מה אפשר/.test(norm(raw))) return say(HELP);

  const isCancel = is('cancel'), isSwap = is('swap'), isMove = is('move'), isChange = is('change');
  const isBook = is('book'), isBlock = is('block'), isClosed = is('closed');
  const apptVerb = isCancel || isMove || isBook || isBlock;

  // ---- שעות עבודה קבועות (לפי ימים בשבוע) ----
  const weekdays = parseWeekdays(raw, toks, used, ctx);
  const range = parseRange(raw);
  const hoursTalk = is('hoursWord');
  if (weekdays.length && (range || isClosed) && !apptVerb && !(isSwap && !hoursTalk)
      && !/(מחר|היום|\d{1,2}\/\d{1,2})/.test(norm(raw))) {
    const st = findStaff(toks, used, ctx);
    const who = st ? `של ${st.item.name}` : 'של המספרה';
    const names = weekdays.map((d) => DAYS[d]).join(', ');
    if (isClosed && !range) {
      return { kind: 'hours', staffId: st?.item.id ?? null, days: weekdays, open: false, from: '09:00', to: '19:00',
        summary: `לסמן את יום ${names} כיום סגור (שעות העבודה ${who}).` };
    }
    if (!range) return say('לא הבנתי את השעות. כתוב למשל: "יום שני 8:00-19:00".');
    return { kind: 'hours', staffId: st?.item.id ?? null, days: weekdays, open: true, from: hhmm(range[0]), to: hhmm(range[1]),
      summary: `לשנות את שעות העבודה ${who} ביום ${names}: מ-${hhmm(range[0])} עד ${hhmm(range[1])}.` };
  }

  // ---- משך שירות ----
  const dur = parseDuration(raw);
  const priceWord = is('price') || /₪|ש"ח/.test(raw);
  if (dur && !apptVerb && !priceWord) {
    const st = findStaff(toks, used, ctx);
    if (st) markUsed(used, st);
    const sv = findService(toks, used, ctx);
    if (sv) {
      if (dur < 5 || dur > 480) return say('המשך צריך להיות בין 5 דקות ל-8 שעות.');
      if (st) {
        if (!doers(sv.id, ctx).some((t) => t.id === st.item.id)) return say(`${st.item.name} לא מבצע/ת את "${sv.name}". אפשר לשנות את זה במסך שירותים.`);
        const old = durFor(sv, st.item.id, ctx);
        return { kind: 'duration', serviceId: sv.id, staffId: st.item.id, minutes: dur,
          summary: `לשנות את הזמן של "${sv.name}" אצל ${st.item.name} מ-${old} ל-${dur} דקות.` };
      }
      return { kind: 'duration', serviceId: sv.id, staffId: null, minutes: dur,
        summary: `לשנות את משך "${sv.name}" מ-${sv.duration_min} ל-${dur} דקות (לכל מי שאין לו זמן אישי).` };
    }
    used.clear();
  }

  // ---- מחיר ----
  if (priceWord && !apptVerb) {
    const sv = findService(toks, used, ctx);
    const price = parsePrice(raw);
    if (sv && price != null) {
      return { kind: 'price', serviceId: sv.id, price, summary: `לשנות את המחיר של "${sv.name}" מ-${sv.price} ל-${price} ₪.` };
    }
    if (!sv) return say('על איזה שירות? כתוב למשל: "מחיר תספורת 60 ש״ח".');
  }

  // ---- חסימה / יום חופש בתאריך ----
  if (isBlock || (isClosed && !weekdays.length)) {
    const st = findStaff(toks, used, ctx);
    if (st) markUsed(used, st);
    const date = parseDate(raw, toks, used, now);
    if (!date) return say('לאיזה יום? כתוב למשל: "תחסום מחר 12-14 אצל בר" או "בר בחופש ביום שלישי".');
    const staffIds = st ? [st.item.id] : ctx.team.filter((t) => t.active).map((t) => t.id);
    let from: string, to: string;
    if (range) { from = hhmm(range[0]); to = hhmm(range[1]); }
    else {
      const hs = staffIds.map((id) => dayHours(id, date.getDay(), ctx)).filter((h) => h?.is_open);
      if (!hs.length) return say(`${fmtDay(date, now)} זה כבר יום סגור — אין מה לחסום.`);
      from = hs.map((h) => h!.open_time.slice(0, 5)).sort()[0];
      to = hs.map((h) => h!.close_time.slice(0, 5)).sort().reverse()[0];
    }
    const whom = st ? st.item.name : 'כל הצוות';
    return { kind: 'block', date, staffIds, from, to, summary: `לחסום את ${fmtDay(date, now)} מ-${from} עד ${to} אצל ${whom}, כדי שלא יקבעו תורים.` };
  }

  // ---- ביטול ----
  if (isCancel) {
    const groups = clientGroups(toks, used, ctx, true);
    if (!groups.length) return say('את התור של מי לבטל? כתוב את שם הלקוח, למשל: "תבטל את התור של עדי סרוסי".');
    const c = whichOf(groups[0]);
    if (typeof c === 'string') return say(c);
    if (!c.appts.length) return say(`ל${c.name} אין תורים עתידיים.`);
    markUsed(used, groups[0][0]);
    const date = parseDate(raw, toks, used, now);
    const pool = date ? c.appts.filter((a) => sameDay(new Date(a.starts_at), date)) : c.appts;
    const appt = (pool.length ? pool : c.appts)[0];
    const more = c.appts.length > 1 ? `\n(יש ל${c.name} עוד ${c.appts.length - 1} תורים עתידיים — הם יישארו.)` : '';
    return { kind: 'cancel', appt, summary: `לבטל את התור:\n${apptLine(appt, now)}${more}` };
  }

  // ---- החלפה ----
  if (isSwap) {
    const groups = clientGroups(toks, used, ctx, true);
    if (!groups.length) return say('את התור של מי להחליף? כתוב למשל: "תחליף את התור של עדי עם התור של יוסי".');
    const a = whichOf(groups[0]);
    if (typeof a === 'string') return say(a);
    if (!a.appts.length) return say(`ל${a.name} אין תורים עתידיים.`);
    const appt = a.appts[0];
    if (groups.length >= 2) {
      const b = whichOf(groups[1].filter((h) => h.item.key !== a.key).length ? groups[1].filter((h) => h.item.key !== a.key) : groups[1]);
      if (typeof b === 'string') return say(b);
      if (b.key === a.key) return say('צריך שני לקוחות שונים כדי להחליף.');
      if (b.appts.length) {
        const other = b.appts[0];
        return { kind: 'swap', a: appt, b: other,
          summary: `להחליף בין שני התורים:\n• ${apptLine(appt, now)}\n• ${apptLine(other, now)}\n\nכל לקוח יקבל את השעה של השני.` };
      }
      return { kind: 'replace', appt, name: b.name, phone: b.phone,
        summary: `לתת את התור של ${a.name} (${a.appts.length ? fmtWhen(new Date(appt.starts_at), now) : ''} אצל ${appt.staff_name}) ל${b.name} (${b.phone}).` };
    }
    // לקוח חדש שלא במאגר — צריך שם וטלפון
    markUsed(used, groups[0][0]);
    const phone = parsePhone(raw);
    const name = leftoverName(toks, used);
    if (phone && name.length >= 2) {
      return { kind: 'replace', appt, name, phone, summary: `לתת את התור של ${a.name} (${fmtWhen(new Date(appt.starts_at), now)} אצל ${appt.staff_name}) ל${name} (${phone}).` };
    }
    return say(`עם מי להחליף את התור של ${a.name}?\n• לקוח שיש לו תור: "תחליף את התור של ${a.name.split(' ')[0]} עם יוסי"\n• לקוח חדש: "תחליף את התור של ${a.name.split(' ')[0]} ליוסי 0501234567"`);
  }

  // ---- קביעת תור חדש ----
  if (isBook) {
    const groups = clientGroups(toks, used, ctx, false);
    let client: Client | null = null;
    if (groups.length) {
      const c = whichOf(groups[0]);
      if (typeof c === 'string') return say(c);
      client = c;
      markUsed(used, groups[0][0]);
    }
    const st = findStaff(toks, used, ctx);
    if (st) markUsed(used, st);
    const svFound = findService(toks, used, ctx);
    const date = parseDate(raw, toks, used, now);
    const time = parseTime(raw);
    if (!date && time == null) return say('לאיזה יום ושעה? כתוב למשל: "תקבע תור לעדי מחר ב-10 אצל בר".');
    if (time == null) return say('באיזו שעה? כתוב למשל: "...ב-10:30".');
    const day = date ?? dayStart(now);
    const start = new Date(day); start.setHours(Math.floor(time / 60), time % 60, 0, 0);
    if (start < now) return say('השעה הזאת כבר עברה.');
    // מי מבצע ואיזה שירות
    const active = ctx.team.filter((t) => t.active);
    let staff = st?.item ?? null;
    let sv = svFound;
    if (!sv && staff) sv = ctx.services.find((s) => s.active && doers(s.id, ctx).some((t) => t.id === staff!.id)) ?? null;
    if (!sv) sv = ctx.services.find((s) => s.active) ?? null;
    if (!sv) return say('אין עדיין שירותים במספרה.');
    if (!staff) {
      const d = doers(sv.id, ctx);
      if (d.length === 1 || active.length === 1) staff = d[0] ?? active[0];
      else return say(`אצל מי? כתוב למשל: "...אצל ${d[0]?.name ?? active[0]?.name}".`);
    }
    if (!doers(sv.id, ctx).some((t) => t.id === staff!.id)) return say(`${staff.name} לא מבצע/ת את "${sv.name}".`);
    const phone = client?.phone ?? parsePhone(raw);
    const name = client?.name ?? leftoverName(toks, used);
    if (!name || name.length < 2) return say('לאיזה לקוח? כתוב שם וטלפון, למשל: "תקבע תור ליוסי כהן 0501234567 מחר ב-10".');
    if (!phone) return say(`${name} לא נמצא/ת במאגר הלקוחות. כתוב גם מספר טלפון, למשל: "...${name} 0501234567".`);
    const minutes = durFor(sv, staff.id, ctx);
    return { kind: 'book', start, minutes, staffId: staff.id, serviceId: sv.id, name, phone,
      summary: `לקבוע תור חדש:\n${name} (${phone}) — ${sv.name}, ${fmtWhen(start, now)} אצל ${staff.name} (${minutes} דק׳).` };
  }

  // ---- הזזת תור ----
  if (isMove || isChange) {
    const groups = clientGroups(toks, used, ctx, true);
    if (groups.length) {
      const c = whichOf(groups[0]);
      if (typeof c === 'string') return say(c);
      if (!c.appts.length) return say(`ל${c.name} אין תורים עתידיים.`);
      markUsed(used, groups[0][0]);
      const appt = c.appts[0];
      const st = findStaff(toks, used, ctx);
      if (st) markUsed(used, st);
      const date = parseDate(raw, toks, used, now);
      const time = parseTime(raw);
      if (!date && time == null && !st) return say(`לאן להעביר את התור של ${c.name}? כתוב למשל: "תזיז את התור של ${c.name.split(' ')[0]} למחר ב-12:00".`);
      const old = new Date(appt.starts_at);
      const start = new Date(date ?? old);
      if (time != null) start.setHours(Math.floor(time / 60), time % 60, 0, 0);
      else start.setHours(old.getHours(), old.getMinutes(), 0, 0);
      if (start < now) return say('השעה הזאת כבר עברה.');
      const staffId = st?.item.id ?? appt.staff_id;
      const staffName = st?.item.name ?? appt.staff_name;
      if (start.getTime() === old.getTime() && staffId === appt.staff_id) return say('התור כבר נמצא בדיוק בזמן הזה.');
      return { kind: 'move', appt, start, staffId,
        summary: `להעביר את התור:\n${apptLine(appt, now)}\n➜ ${fmtWhen(start, now)} אצל ${staffName}` };
    }
    if (isMove) return say('את התור של מי להזיז? כתוב את שם הלקוח, למשל: "תזיז את התור של עדי למחר ב-12:00".');
  }

  // ---- הצגת תורים ----
  if ((is('ask') && is('list')) || has(toks, ['תורים', 'יומן', 'לוז'])) {
    const st = findStaff(toks, used, ctx);
    if (st) markUsed(used, st);
    const date = parseDate(raw, toks, used, now) ?? dayStart(now);
    const list = ctx.appts
      .filter((a) => a.status === 'booked' && sameDay(new Date(a.starts_at), date) && (!st || a.staff_id === st.item.id))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    const whom = st ? ` אצל ${st.item.name}` : '';
    if (!list.length) return say(`אין תורים ${fmtDay(date, now)}${whom}.`);
    const books = list.filter((a) => a.kind === 'booking').length;
    const lines = list.map((a) => a.kind === 'block'
      ? `${fmtTime(new Date(a.starts_at))}–${fmtTime(new Date(a.ends_at))} 🔒 ${a.customer_name}${st ? '' : ` (${a.staff_name})`}`
      : `${fmtTime(new Date(a.starts_at))} ${a.customer_name} — ${a.service_name}${st ? '' : ` (${a.staff_name})`}`);
    return say(`התורים ${fmtDay(date, now)}${whom} (${books}):\n${lines.join('\n')}`);
  }

  return say(NOT_UNDERSTOOD);
}
