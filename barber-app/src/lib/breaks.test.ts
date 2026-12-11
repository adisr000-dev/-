import assert from 'node:assert/strict';
import { test } from 'node:test';
import { breakBusy, breaksError, breaksOn, inBreak } from './breaks.ts';
import { availableSlots } from './slots.ts';

const B = [
  { start_time: '12:30', end_time: '13:00', days: [0, 1, 2, 3, 4] },
  { start_time: '16:00:00', end_time: '16:30:00', days: [2] },
];

test('breaks per weekday, off when disabled', () => {
  assert.deepEqual(breaksOn(2, B, true), [[750, 780], [960, 990]]);
  assert.deepEqual(breaksOn(5, B, true), []);
  assert.deepEqual(breaksOn(2, B, false), []);
  assert.equal(inBreak(1, 12 * 60 + 45, B, true), true);
  assert.equal(inBreak(1, 13 * 60, B, true), false);
});

test('slots skip the break', () => {
  const day = new Date(2027, 0, 5); // יום שלישי
  const now = new Date(2027, 0, 1);
  const busy = breakBusy(day, ['a'], B, true);
  const slots = availableSlots(day, { is_open: true, open_time: '12:00', close_time: '14:00' }, 30, busy, now, 15)
    .map((d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`);
  assert.deepEqual(slots, ['12:00', '13:00', '13:15', '13:30']);
});

test('validation', () => {
  assert.equal(breaksError(B.map((b) => ({ ...b, start_time: b.start_time.slice(0, 5), end_time: b.end_time.slice(0, 5) }))), null);
  assert.match(breaksError([{ start_time: '13:00', end_time: '12:00', days: [1] }]) ?? '', /אחרי/);
  assert.match(breaksError([{ start_time: '13:00', end_time: '13:30', days: [] }]) ?? '', /יום/);
  assert.match(breaksError([{ start_time: '1:00', end_time: '13:30', days: [1] }]) ?? '', /פורמט/);
});

test('break for one calendar only', () => {
  const only = [{ start_time: '12:00', end_time: '12:30', days: [1], staff_ids: ['noa'] }];
  assert.deepEqual(breaksOn(1, only, true, 'noa'), [[720, 750]]);
  assert.deepEqual(breaksOn(1, only, true, 'matan'), []);
  assert.equal(breakBusy(new Date(2027, 0, 4), ['matan', 'noa'], only, true).map((b) => b.staffId).join(), 'noa');
});
