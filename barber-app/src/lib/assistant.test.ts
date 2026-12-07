import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, parseDuration, type Ctx } from './assistant.ts';

// יום שלישי 8/12/2026 09:00
const now = new Date(2026, 11, 8, 9, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const S = 'shop';
const team = [
  { id: 'matan', shop_id: S, name: 'מתן סרוסי', photo_url: null, active: true, sort: 0 },
  { id: 'bar', shop_id: S, name: 'בר', photo_url: null, active: true, sort: 1 },
  { id: 'nofar', shop_id: S, name: 'נופר', photo_url: null, active: true, sort: 2 },
];
const services = [
  { id: 'cut', shop_id: S, name: 'תספורת גבר/ילד', duration_min: 15, price: 50, active: true, category: null },
  { id: 'laser', shop_id: S, name: 'הסרת שיער בלייזר', duration_min: 30, price: 150, active: true, category: null },
];
const links = [
  { shop_id: S, service_id: 'cut', staff_id: 'matan' },
  { shop_id: S, service_id: 'cut', staff_id: 'bar' },
  { shop_id: S, service_id: 'laser', staff_id: 'nofar' },
];
const appt = (id: string, name: string, phone: string, staff: string, staffName: string, s: string, e: string) => ({
  id, shop_id: S, service_id: 'cut', service_name: 'תספורת גבר/ילד', staff_id: staff, staff_name: staffName,
  customer_name: name, customer_phone: phone, starts_at: s, ends_at: e, status: 'booked' as const, kind: 'booking' as const,
});
const ctx: Ctx = {
  now, team, services, links,
  durs: [{ shop_id: S, service_id: 'cut', staff_id: 'bar', duration_min: 20 }],
  hours: [0, 1, 2, 3, 4, 5].map((d) => ({ shop_id: S, weekday: d, is_open: true, open_time: '09:00:00', close_time: '19:00:00' })),
  staffHours: [],
  appts: [
    appt('a1', 'עדי סרוסי', '0501111111', 'bar', 'בר', at(8, 10), at(8, 10, 20)),
    appt('a2', 'יוסי כהן', '0502222222', 'matan', 'מתן סרוסי', at(9, 12), at(9, 12, 15)),
    appt('a3', 'עדי לוי', '0503333333', 'matan', 'מתן סרוסי', at(10, 11), at(10, 11, 15)),
  ],
  customers: [{ name: 'דנה ישראלי', phone: '0504444444' }],
};

test('hours: Monday 8-19 for the shop', () => {
  const p = parse('תשנה לי את השעות עבודה ביום שני מ8:00- 19:00', ctx);
  assert.equal(p.kind, 'hours');
  if (p.kind === 'hours') { assert.deepEqual(p.days, [1]); assert.equal(p.from, '08:00'); assert.equal(p.to, '19:00'); assert.equal(p.staffId, null); }
});

test('hours: staff day closed, and day ranges', () => {
  const p = parse('בר לא עובד, יום שישי סגור', ctx);
  assert.equal(p.kind, 'hours');
  if (p.kind === 'hours') { assert.equal(p.staffId, 'bar'); assert.equal(p.open, false); assert.deepEqual(p.days, [5]); }
  const r = parse("ימים א'-ה' 10-20", ctx);
  assert.equal(r.kind, 'hours');
  if (r.kind === 'hours') assert.deepEqual(r.days, [0, 1, 2, 3, 4]);
});

test('duration: Bar haircut from 20 to half an hour (typo "חצי שנה")', () => {
  const p = parse('לשנות את זמני התספורת של בר מ20 דקות לחצי שנה', ctx);
  assert.equal(p.kind, 'duration');
  if (p.kind === 'duration') { assert.equal(p.staffId, 'bar'); assert.equal(p.serviceId, 'cut'); assert.equal(p.minutes, 30); }
  assert.equal(parseDuration('שעה וחצי'), 90);
  assert.equal(parseDuration('45 דקות'), 45);
});

test('duration for staff that does not do the service is refused', () => {
  const p = parse('תשנה את הלייזר של בר ל-40 דקות', ctx);
  assert.equal(p.kind, 'reply');
});

test('price', () => {
  const p = parse('מחיר תספורת 60 ש"ח', ctx);
  assert.equal(p.kind, 'price');
  if (p.kind === 'price') assert.equal(p.price, 60);
});

test('cancel by full name; first name only is ambiguous', () => {
  const p = parse('תבטל את התור של עדי סרוסי', ctx);
  assert.equal(p.kind, 'cancel');
  if (p.kind === 'cancel') assert.equal(p.appt.id, 'a1');
  const q = parse('תבטל את התור של עדי', ctx);
  assert.equal(q.kind, 'reply');
  assert.match((q as { text: string }).text, /כמה לקוחות/);
});

test('move to tomorrow at 12', () => {
  const p = parse('תזיז את התור של יוסי למחר ב-12:30', ctx);
  assert.equal(p.kind, 'move');
  if (p.kind === 'move') { assert.equal(p.start.getDate(), 9); assert.equal(p.start.getHours(), 12); assert.equal(p.start.getMinutes(), 30); assert.equal(p.staffId, 'matan'); }
  const q = parse('תעביר את התור של יוסי לבר ב-4', ctx);
  assert.equal(q.kind, 'move');
  if (q.kind === 'move') { assert.equal(q.staffId, 'bar'); assert.equal(q.start.getHours(), 16); }
});

test('swap two customers / give slot to another customer', () => {
  const p = parse('תחליף לי את התור של עדי סרוסי עם יוסי', ctx);
  assert.equal(p.kind, 'swap');
  if (p.kind === 'swap') { assert.equal(p.a.id, 'a1'); assert.equal(p.b.id, 'a2'); }
  const r = parse('תחליף את התור של עדי סרוסי עם דנה', ctx);
  assert.equal(r.kind, 'replace');
  if (r.kind === 'replace') assert.equal(r.phone, '0504444444');
  const n = parse('תחליף את התור של עדי סרוסי למשה פרץ 0527654321', ctx);
  assert.equal(n.kind, 'replace');
  if (n.kind === 'replace') { assert.equal(n.name, 'משה פרץ'); assert.equal(n.phone, '0527654321'); }
  assert.equal(parse('תחליף לי את התור של עדי סרוסי עם לקוח אחר', ctx).kind, 'reply');
});

test('book for known customer uses staff time', () => {
  const p = parse('תקבע תור לדנה מחר ב-10 אצל בר', ctx);
  assert.equal(p.kind, 'book');
  if (p.kind === 'book') { assert.equal(p.staffId, 'bar'); assert.equal(p.minutes, 20); assert.equal(p.phone, '0504444444'); assert.equal(p.start.getHours(), 10); }
  const l = parse('תקבע תור לייזר לדנה ביום חמישי ב-11', ctx);
  assert.equal(l.kind, 'book');
  if (l.kind === 'book') { assert.equal(l.staffId, 'nofar'); assert.equal(l.start.getDate(), 10); }
});

test('block tomorrow 12-14 at Matan; list today', () => {
  const p = parse('תחסום מחר 12-14 אצל מתן', ctx);
  assert.equal(p.kind, 'block');
  if (p.kind === 'block') { assert.deepEqual(p.staffIds, ['matan']); assert.equal(p.from, '12:00'); assert.equal(p.to, '14:00'); }
  const l = parse('מה התורים היום?', ctx);
  assert.equal(l.kind, 'reply');
  assert.match((l as { text: string }).text, /עדי סרוסי/);
});

test('unknown text gets help', () => {
  assert.match((parse('שלום', ctx) as { text: string }).text, /לא הבנתי/);
});
