import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateWords } from './dateWords.ts';

const dict = { 'מאי': 'May', 'דצמבר': 'December', 'שני': 'Monday', 'ראשון': 'Sunday' };

test('month inside a date is translated', () => {
  assert.equal(dateWords('8 דצמבר 2026', dict), '8 December 2026');
  assert.equal(dateWords('עודכן: 8 מאי', dict), 'עודכן: 8 May');
});
test('weekday before a date or after "יום" is translated', () => {
  assert.equal(dateWords('שני 15.12', dict), 'Monday 15.12');
  assert.equal(dateWords('יום ראשון, 8 דצמבר', dict), 'Sunday, 8 December');
});
test('names are not translated', () => {
  assert.equal(dateWords('שני 10:30', dict), 'שני 10:30');
  assert.equal(dateWords('מאי לוי 14:00', dict), 'מאי לוי 14:00');
});
