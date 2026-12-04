import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableSlots, availableSlotsForStaff, fmtTime } from './slots.ts';

const day = new Date(2030, 0, 6); // יום ראשון
const hours = { is_open: true, open_time: '09:00:00', close_time: '11:00:00' };
const past = new Date(2020, 0, 1);

test('closed day has no slots', () => {
  assert.deepEqual(availableSlots(day, { ...hours, is_open: false }, 30, [], past), []);
});

test('full free morning, 30 min service, 15 min step', () => {
  const s = availableSlots(day, hours, 30, [], past).map(fmtTime);
  assert.deepEqual(s, ['09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30']);
});

test('busy appointment blocks overlapping slots', () => {
  const busy = [{ start: new Date(2030, 0, 6, 9, 30), end: new Date(2030, 0, 6, 10, 0) }];
  const s = availableSlots(day, hours, 30, busy, past).map(fmtTime);
  assert.deepEqual(s, ['09:00', '10:00', '10:15', '10:30']);
});

test('slots in the past are hidden', () => {
  const now = new Date(2030, 0, 6, 10, 5);
  const s = availableSlots(day, hours, 30, [], now).map(fmtTime);
  assert.deepEqual(s, ['10:15', '10:30']);
});

test('fastest: slot is free if any staff member is free', () => {
  const busy = [
    { staffId: 'a', start: new Date(2030, 0, 6, 9, 0), end: new Date(2030, 0, 6, 10, 0) },
    { staffId: 'b', start: new Date(2030, 0, 6, 9, 0), end: new Date(2030, 0, 6, 9, 30) },
  ];
  const s = availableSlotsForStaff(day, hours, 30, ['a', 'b'], busy, past);
  assert.deepEqual(s.slice(0, 3).map((x) => [fmtTime(x.start), x.staffId]), [['09:30', 'b'], ['09:45', 'b'], ['10:00', 'a']]);
});

import { gridRange, weekStart } from './slots.ts';

test('weekStart returns Sunday', () => {
  const ws = weekStart(new Date(2026, 11, 10, 15)); // חמישי 10/12/2026
  assert.equal(ws.getDay(), 0);
  assert.equal(ws.getDate(), 6);
});

test('gridRange spans earliest open to latest close', () => {
  const r = gridRange([
    { is_open: true, open_time: '09:00', close_time: '19:00' },
    { is_open: true, open_time: '08:00', close_time: '14:00' },
    { is_open: false, open_time: '06:00', close_time: '23:00' },
  ]);
  assert.deepEqual(r, [480, 1140]);
});

import { availableSlotsByStaffHours, hoursForStaff, mergeHours, staffForService } from './slots.ts';

test('staff with own hours uses them; others use shop hours', () => {
  const shop = [{ weekday: 1, is_open: true, open_time: '09:00', close_time: '19:00' }];
  const own = [{ staff_id: 'n', weekday: 1, is_open: true, open_time: '10:00', close_time: '12:00' }];
  assert.equal(hoursForStaff('n', 1, own, shop)?.open_time, '10:00');
  assert.equal(hoursForStaff('n', 2, own, shop)?.is_open, false); // יום שלא הוגדר לה = סגור
  assert.equal(hoursForStaff('m', 1, own, shop)?.open_time, '09:00');
});

test('staffForService: unassigned service = everyone', () => {
  const team = [{ id: 'm' }, { id: 'n' }];
  assert.deepEqual(staffForService('laser', team, [{ service_id: 'laser', staff_id: 'n' }]).map((t) => t.id), ['n']);
  // נופר שויכה ללייזר → לא מבצעת שירותים שלא שויכו
  assert.deepEqual(staffForService('cut', team, [{ service_id: 'laser', staff_id: 'n' }]).map((t) => t.id), ['m']);
  // אין שיוכים בכלל → כולם
  assert.deepEqual(staffForService('cut', team, []).map((t) => t.id), ['m', 'n']);
});

test('slots by staff hours respect each person hours', () => {
  const mon = new Date(2030, 0, 7);
  const slots = availableSlotsByStaffHours(mon, [
    { id: 'n', hours: { is_open: true, open_time: '10:00', close_time: '11:00' } },
  ], 30, [], new Date(2029, 0, 1));
  assert.deepEqual(slots.map((s) => s.start.getHours() * 60 + s.start.getMinutes()), [600, 615, 630]);
  assert.deepEqual(mergeHours([{ is_open: true, open_time: '10:00', close_time: '12:00' }, { is_open: true, open_time: '09:00', close_time: '11:00' }]), { is_open: true, open_time: '09:00', close_time: '12:00' });
});
