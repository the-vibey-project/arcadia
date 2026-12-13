import { describe, expect, it } from 'vitest';
import {
  BillingPolicy,
  FOUNDING_SEATS,
  isoDate,
  PLAN_OFFERS,
  type Entitlement,
  type SubscriptionSnapshot,
} from '../src';

const policy = new BillingPolicy();
const foundingOpen = new BillingPolicy({ foundingOpen: true });
const day = isoDate;
const sub = (over: Partial<SubscriptionSnapshot>): SubscriptionSnapshot => ({
  plan: 'pro_monthly',
  status: 'active',
  periodStart: day('2026-12-01'),
  periodEnd: day('2027-01-01'),
  ...over,
});
const today = day('2026-12-10');

describe('BillingPolicy.offer', () => {
  it('names each plan the pricing page sells, and nothing else', () => {
    expect(policy.offer('pro_monthly')).toBe(PLAN_OFFERS.pro_monthly);
    expect(foundingOpen.offer('founding_lifetime')?.mode).toBe('payment');
    expect(policy.offer('free')).toBeUndefined();
    expect(policy.offer('toString')).toBeUndefined();
    expect(policy.offer('')).toBeUndefined();
  });

  it('prices Pro like a 3-credit course', () => {
    expect(policy.offer('pro_monthly')?.cents).toBe(12000);
    expect(policy.offer('pro_annual')?.cents).toBe(120000);
    expect(foundingOpen.offer('founding_lifetime')?.cents).toBe(480000);
    expect(policy.offer('pro_monthly')?.trialDays).toBe(7);
    expect(foundingOpen.offer('founding_lifetime')?.trialDays).toBe(0);
  });

  it('keeps the Founding pass off sale unless the flag opens it', () => {
    expect(policy.offer('founding_lifetime')).toBeUndefined();
    expect(new BillingPolicy({ foundingOpen: false }).offer('founding_lifetime')).toBeUndefined();
    expect(policy.offer('pro_annual')).toBe(PLAN_OFFERS.pro_annual);
    expect(foundingOpen.offer('founding_lifetime')).toBe(PLAN_OFFERS.founding_lifetime);
  });
});

describe('BillingPolicy.derive', () => {
  it('is free with no subscriptions', () => {
    expect(policy.derive([], false)).toEqual({ plan: 'free', activeThrough: null });
  });

  it('keeps a lifetime pass whatever the subscriptions say', () => {
    expect(policy.derive([sub({ status: 'canceled' })], true)).toEqual({
      plan: 'founding_lifetime',
      activeThrough: null,
    });
  });

  it('opens access through the end of an active or trialing period', () => {
    expect(policy.derive([sub({})], false)).toEqual({
      plan: 'pro_monthly',
      activeThrough: day('2027-01-01'),
    });
    expect(
      policy.derive([sub({ status: 'trialing', periodEnd: day('2026-12-17') })], false),
    ).toEqual({ plan: 'pro_monthly', activeThrough: day('2026-12-17') });
  });

  it('stops a failed renewal at the day its unpaid period began', () => {
    expect(policy.derive([sub({ status: 'past_due' })], false)).toEqual({
      plan: 'pro_monthly',
      activeThrough: day('2026-12-01'),
    });
  });

  it('gives nothing for canceled, unpaid, incomplete or paused subscriptions', () => {
    for (const status of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']) {
      expect(policy.derive([sub({ status })], false).plan).toBe('free');
    }
  });

  it('takes the subscription that is paid furthest ahead', () => {
    const annual = sub({ plan: 'pro_annual', periodEnd: day('2027-12-01') });
    const ended = sub({ status: 'canceled', periodEnd: day('2028-01-01') });
    expect(policy.derive([sub({}), annual, ended, sub({})], false)).toEqual({
      plan: 'pro_annual',
      activeThrough: day('2027-12-01'),
    });
  });
});

describe('BillingPolicy.verdict', () => {
  const pro: Entitlement = { plan: 'pro_annual', activeThrough: day('2027-06-01') };
  const lapsed: Entitlement = { plan: 'pro_monthly', activeThrough: day('2026-11-30') };
  const lifetime: Entitlement = { plan: 'founding_lifetime', activeThrough: null };

  it('lets a new learner buy any plan', () => {
    expect(policy.verdict('pro_monthly', null, today, 0)).toBe('ok');
    expect(policy.verdict('founding_lifetime', null, today, 0)).toBe('ok');
  });

  it('sends a subscriber to the portal instead of a second subscription', () => {
    expect(policy.verdict('pro_monthly', pro, today, 0)).toBe('already');
    expect(policy.verdict('pro_annual', lapsed, today, 0)).toBe('ok');
  });

  it('lets a subscriber trade up to the lifetime pass', () => {
    expect(policy.verdict('founding_lifetime', pro, today, 0)).toBe('ok');
  });

  it('sells nothing more to a Founding Member', () => {
    expect(policy.verdict('pro_monthly', lifetime, today, 0)).toBe('already');
    expect(policy.verdict('founding_lifetime', lifetime, today, 0)).toBe('already');
  });

  it('stops selling Founding passes at the seat limit', () => {
    expect(policy.verdict('founding_lifetime', null, today, FOUNDING_SEATS - 1)).toBe('ok');
    expect(policy.verdict('founding_lifetime', null, today, FOUNDING_SEATS)).toBe('sold_out');
  });
});

describe('BillingPolicy trial and seats', () => {
  it('gives the trial only to someone who has never subscribed', () => {
    expect(policy.trialDays(PLAN_OFFERS.pro_monthly, false)).toBe(7);
    expect(policy.trialDays(PLAN_OFFERS.pro_monthly, true)).toBe(0);
    expect(policy.trialDays(PLAN_OFFERS.founding_lifetime, false)).toBe(0);
  });

  it('never counts seats below zero', () => {
    expect(policy.seatsLeft(0)).toBe(FOUNDING_SEATS);
    expect(policy.seatsLeft(FOUNDING_SEATS + 3)).toBe(0);
  });
});
