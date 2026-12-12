import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normDate, normTime, parseAnyCustomers, parseAppointments, parseCustomers, parseVCard } from './importParse.ts';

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

test('vCard: iPhone / Google export, mobile preferred, folded lines', () => {
  const v = [
    'BEGIN:VCARD', 'VERSION:3.0', 'N:כהן;דני;;;', 'FN:דני כהן',
    'TEL;type=HOME:03-5551234', 'TEL;type=CELL;type=VOICE:+972 50-111-2222', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'N:;Ron;;;', 'item1.TEL:052333', ' 4444', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:3.0', 'ORG:מאפיית השכונה', 'END:VCARD',
  ].join('\r\n');
  const r = parseVCard(v);
  assert.deepEqual(r[0], { name: 'דני כהן', phone: '0501112222', note: '' });
  assert.deepEqual(r[1], { name: 'Ron', phone: '0523334444', note: '' });
  assert.deepEqual(r[2], { name: 'מאפיית השכונה', phone: '', note: '' });
  assert.equal(parseAnyCustomers(v).length, 3);
});

test('vCard: old Android quoted-printable Hebrew', () => {
  const v = 'BEGIN:VCARD\nVERSION:2.1\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:;=D7=93=D7=A0=D7=99;;;\nTEL;CELL:0541234567\nEND:VCARD\n';
  assert.deepEqual(parseVCard(v), [{ name: 'דני', phone: '0541234567', note: '' }]);
});
test('vCard: photo padding', () => {
  const r = parseVCard('BEGIN:VCARD\nFN:Dana\nPHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ==\nTEL;type=CELL:0501112222\nEND:VCARD\n');
  assert.equal(r[0].phone.replace(/\D/g,'').slice(-9), '501112222'); assert.equal(r[0].name, 'Dana');
});
test('vCard: note ending =', () => {
  const r = parseVCard('BEGIN:VCARD\nNOTE:a=b=\nFN:Dana\nTEL:0501112222\nEND:VCARD\n');
  assert.equal(r[0].name, 'Dana');
});
test('vCard: QP soft break still joined', () => {
  const r = parseVCard('BEGIN:VCARD\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D7=93=D7=A0=\n=D7=94\nTEL:0501112222\nEND:VCARD\n');
  assert.equal(r[0].name, 'דנה');
});
