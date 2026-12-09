import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normDate, normTime, parseAppointments, parseCustomers } from './importParse.ts';

test('customers from Excel paste with headers', () => {
  const r = parseCustomers('שם\tטלפון\tהערות\nדני כהן\t050-111-2222\tאוהב קצר\nרון לוי\t+972 52 333 4444\t\n');
  assert.deepEqual(r, [
    { name: 'דני כהן', phone: '0501112222', note: 'אוהב קצר' },
    { name: 'רון לוי', phone: '0523334444', note: '' },
  ]);
});

test('customers without headers, phone first', () => {
  const r = parseCustomers('0501112222,דני\n"052-333-4444","כהן, רון"');
  assert.equal(r[0].name, 'דני');
  assert.equal(r[1].name, 'כהן, רון');
  assert.equal(r[1].phone, '0523334444');
});

test('first + last name columns', () => {
  const r = parseCustomers('שם פרטי;שם משפחה;נייד\nדני;כהן;501112222');
  assert.deepEqual(r[0], { name: 'דני כהן', phone: '0501112222', note: '' });
});

test('dates and times', () => {
  assert.equal(normDate('5/1/2027'), '2027-01-05');
  assert.equal(normDate('15.12.26'), '2026-12-15');
  assert.equal(normDate('2026-12-15'), '2026-12-15');
  assert.equal(normTime('9:05'), '09:05');
  assert.equal(normTime('10:30:00'), '10:30');
});

test('appointments with combined date-time column', () => {
  const r = parseAppointments('מועד,לקוח,טלפון,שירות,ספר\n15/12/2026 10:30,דני כהן,0501112222,תספורת גבר,מתן');
  assert.deepEqual(r[0], { date: '2026-12-15', time: '10:30', name: 'דני כהן', phone: '0501112222', service: 'תספורת גבר', staff: 'מתן', minutes: '' });
});
