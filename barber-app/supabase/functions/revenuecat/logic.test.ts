import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planFromSubscriber, shopIds, smsPurchases } from './index.ts';

const NOW = Date.parse('2027-01-15T10:00:00Z');
const day = 86400000;
const iso = (t: number) => new Date(t).toISOString();

test('active subscription gives plan and expiry', () => {
  const r = planFromSubscriber({ subscriptions: { 'torim.pro.monthly': { expires_date: iso(NOW + 10 * day) } } }, NOW);
  assert.deepEqual(r, { plan: 'pro', paidUntil: iso(NOW + 10 * day) });
});

test('upgrade overlap: higher plan wins', () => {
  const r = planFromSubscriber({ subscriptions: {
    'torim.basic.monthly': { expires_date: iso(NOW + 20 * day) },
    'torim.gold.monthly': { expires_date: iso(NOW + 30 * day) },
  } }, NOW);
  assert.equal(r.plan, 'gold');
});

test('google product id with base plan suffix', () => {
  const r = planFromSubscriber({ subscriptions: { 'torim.basic.monthly:monthly': { expires_date: iso(NOW + day) } } }, NOW);
  assert.equal(r.plan, 'basic');
});

test('expired: no plan, last end date', () => {
  const r = planFromSubscriber({ subscriptions: { 'torim.pro.monthly': { expires_date: iso(NOW - 2 * day) } } }, NOW);
  assert.deepEqual(r, { plan: null, paidUntil: iso(NOW - 2 * day) });
});

test('refund ends the subscription at refund time', () => {
  const r = planFromSubscriber({ subscriptions: { 'torim.gold.monthly': { expires_date: iso(NOW + 20 * day), refunded_at: iso(NOW - day) } } }, NOW);
  assert.deepEqual(r, { plan: null, paidUntil: iso(NOW - day) });
});

test('unknown products ignored; nothing → nulls', () => {
  assert.deepEqual(planFromSubscriber({ subscriptions: { 'other.app': { expires_date: iso(NOW + day) } } }, NOW), { plan: null, paidUntil: null });
});

test('sms packs: one entry per purchase', () => {
  const r = smsPurchases({ non_subscriptions: { 'torim.sms.500': [{ id: 'a', store_transaction_id: 't1' }, { id: 'b' }], 'x': [{ id: 'c' }] } });
  assert.deepEqual(r, [{ id: 't1', product: 'torim.sms.500', count: 500 }, { id: 'b', product: 'torim.sms.500', count: 500 }]);
});

test('shop ids from event, including transfers', () => {
  const a = '11111111-2222-3333-4444-555555555555', b = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
  assert.deepEqual(shopIds({ app_user_id: a, aliases: [a, '$RCAnonymousID:x'], transferred_to: [b] }).sort(), [a, b.toLowerCase()].sort());
});

test('Apple product id with capital T (Torim.pro.monthly) counts as pro', () => {
  const r = planFromSubscriber({ subscriptions: { 'Torim.pro.monthly': { expires_date: iso(NOW + 10 * day) } } }, NOW);
  assert.equal(r.plan, 'pro');
});
