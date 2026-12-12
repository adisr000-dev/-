import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billingState, daysLeft, planChange, PLANS, staffFits } from './plans.ts';
import { BUSINESS_KINDS, isNewUsername, kindHours, searchKinds } from './businessKinds.ts';

const now = new Date('2027-01-15T10:00:00Z');
const day = 86400000;
const iso = (ms: number) => new Date(now.getTime() + ms).toISOString();

test('billing state', () => {
  assert.equal(billingState({ plan: null }, now), 'manual');
  assert.equal(billingState({ plan: 'trial', trial_ends_at: iso(3 * day) }, now), 'trial');
  assert.equal(billingState({ plan: 'trial', trial_ends_at: iso(-2 * day) }, now), 'grace');
  assert.equal(billingState({ plan: 'trial', trial_ends_at: iso(-8 * day) }, now), 'locked');
  assert.equal(billingState({ plan: 'pro', paid_until: iso(10 * day), trial_ends_at: iso(-40 * day) }, now), 'active');
  assert.equal(billingState({ plan: 'pro', paid_until: iso(-1 * day) }, now), 'grace');
  assert.equal(billingState({ plan: 'gold', paid_until: iso(-30 * day) }, now), 'locked');
});

test('days left', () => {
  assert.equal(daysLeft(iso(6.2 * day), now), 7);
  assert.equal(daysLeft(iso(-1 * day), now), 0);
  assert.equal(daysLeft(null, now), 0);
});

test('plans: higher plan never leaves less after store fee and full SMS use', () => {
  const net = (p: (typeof PLANS)[number]) => p.price * 0.85 - p.sms * 0.0472;
  for (let i = 1; i < PLANS.length; i++) assert.ok(net(PLANS[i]) > net(PLANS[i - 1]), PLANS[i].id);
});

test('business kinds and templates', () => {
  assert.equal(new Set(BUSINESS_KINDS.map((k) => k.id)).size, BUSINESS_KINDS.length);
  for (const k of BUSINESS_KINDS) for (const s of k.services) assert.ok(s.duration >= 5 && s.duration <= 480 && s.name.length <= 60);
  assert.equal(searchKinds('ציפורניים')[0].id, 'nails');
  const h = kindHours(BUSINESS_KINDS.find((k) => k.id === 'clinic'));
  assert.equal(h.length, 7);
  assert.equal(h[5].open, false);
  assert.ok(isNewUsername('dana-nails'));
  assert.ok(!isNewUsername('1dana'));
  assert.ok(!isNewUsername('da'));
  assert.ok(!isNewUsername('dana.nails'));
});

test('plan changes', () => {
  assert.equal(planChange('trial', false, 'pro'), 'new');
  assert.equal(planChange('pro', false, 'basic'), 'new');
  assert.equal(planChange('pro', true, 'pro'), 'same');
  assert.equal(planChange('basic', true, 'gold'), 'upgrade');
  assert.equal(planChange('gold', true, 'pro'), 'downgrade');
  assert.ok(staffFits(1, 'basic'));
  assert.ok(!staffFits(3, 'basic'));
  assert.ok(staffFits(30, 'gold'));
});
