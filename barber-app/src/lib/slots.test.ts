import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableSlots, fmtTime } from './slots.ts';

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
