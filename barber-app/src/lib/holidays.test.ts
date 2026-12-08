import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holidayOf, withHoliday } from './holidays.ts';

const h = { is_open: true, open_time: '09:00:00', close_time: '19:00:00' };
const rules = { close_on_holidays: true, erev_close: '14:00:00' };

test('known holiday dates', () => {
  assert.equal(holidayOf(new Date(2026, 8, 12))?.name, 'ראש השנה');
  assert.equal(holidayOf(new Date(2027, 3, 22))?.kind, 'yomtov'); // פסח
  assert.equal(holidayOf(new Date(2026, 11, 20)), null);
});

test('closed on yom tov, short on erev', () => {
  assert.equal(withHoliday(new Date(2027, 3, 22), h, rules)?.is_open, false);
  assert.equal(withHoliday(new Date(2027, 3, 21), h, rules)?.close_time, '14:00');
  assert.equal(withHoliday(new Date(2027, 3, 21), h, { close_on_holidays: true, erev_close: null })?.close_time, '19:00:00');
  assert.equal(withHoliday(new Date(2027, 3, 22), h, { close_on_holidays: false })?.is_open, true);
  assert.equal(withHoliday(new Date(2026, 11, 20), h, rules), h);
});
