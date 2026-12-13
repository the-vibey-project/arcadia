import { describe, expect, it } from 'vitest';
import {
  BillingPolicy,
  DEFAULT_SITE_CONFIG,
  isoDate,
  planOffer,
  planOffers,
  resolveSiteConfig,
  type Entitlement,
  type SiteBilling,
  type SiteConfigInput,
  type SubscriptionSnapshot,
} from '../src';

/** The defaults with the lifetime plan on sale: 100 seats at 360.00. */
const billing = (over: NonNullable<SiteConfigInput['billing']> = {}): SiteBilling =>
  resolveSiteConfig({ billing: { ...over, lifetime: { enabled: true, ...over.lifetime } } })
    .billing;

const policy = new BillingPolicy();
const open = new BillingPolicy({ billing: billing() });
const SEATS = 100;
const day = isoDate;
const sub = (over: Partial<SubscriptionSnapshot>): SubscriptionSnapshot => ({
  plan: 'pro_monthly',
  status: 'active',
  periodStart: day('2026-12-01'),
  periodEnd: day('2027-01-01'),
  ...over,
});
const today = day('2026-12-10');

describe('planOffer and planOffers', () => {
  it('prices each plan from the site settings, under the prefix’s lookup keys', () => {
    expect(planOffers(billing())).toEqual([
      {
        plan: 'pro_monthly',
        lookupKey: 'arcadia_pro_monthly',
        mode: 'subscription',
        cents: 1200,
        interval: 'month',
        trialDays: 7,
      },
      {
        plan: 'pro_annual',
        lookupKey: 'arcadia_pro_annual',
        mode: 'subscription',
        cents: 12000,
        interval: 'year',
        trialDays: 7,
      },
      {
        plan: 'lifetime',
        lookupKey: 'arcadia_pro_lifetime',
        mode: 'payment',
        cents: 36000,
        interval: null,
        trialDays: 0,
      },
    ]);
  });

  it('follows the operator’s prefix, amounts and trials', () => {
    const custom = resolveSiteConfig({
      billing: {
        lookupKeyPrefix: 'olympus',
        monthly: { amount: 999, trialDays: 14 },
        annual: { amount: 9900, trialDays: 0 },
      },
    }).billing;
    expect(planOffer(custom, 'pro_monthly')).toMatchObject({
      lookupKey: 'olympus_monthly',
      cents: 999,
      trialDays: 14,
    });
    expect(planOffer(custom, 'pro_annual')).toMatchObject({ cents: 9900, trialDays: 0 });
  });

  it('leaves out every disabled plan, but can still price it', () => {
    const none = resolveSiteConfig({
      billing: { monthly: { enabled: false }, annual: { enabled: false } },
    }).billing;
    expect(planOffers(none)).toEqual([]);
    expect(planOffer(none, 'pro_monthly').cents).toBe(1200);
    expect(planOffers(DEFAULT_SITE_CONFIG.billing).map((o) => o.plan)).toEqual([
      'pro_monthly',
      'pro_annual',
    ]);
  });
});

describe('BillingPolicy.offer', () => {
  it('names each plan on sale, and nothing else', () => {
    expect(policy.offer('pro_monthly')).toEqual(
      planOffer(DEFAULT_SITE_CONFIG.billing, 'pro_monthly'),
    );
    expect(open.offer('lifetime')?.mode).toBe('payment');
    expect(policy.offer('free')).toBeUndefined();
    expect(policy.offer('toString')).toBeUndefined();
    expect(policy.offer('__proto__')).toBeUndefined();
    expect(policy.offer('')).toBeUndefined();
  });

  it('prices each plan as the site says', () => {
    expect(open.offer('pro_monthly')?.cents).toBe(1200);
    expect(open.offer('pro_annual')?.cents).toBe(12000);
    expect(open.offer('lifetime')?.cents).toBe(36000);
    expect(open.offer('pro_monthly')?.trialDays).toBe(7);
    expect(open.offer('lifetime')?.trialDays).toBe(0);
  });

  it('keeps the lifetime plan off sale by default', () => {
    expect(policy.offer('lifetime')).toBeUndefined();
    expect(policy.offer('pro_annual')?.plan).toBe('pro_annual');
  });

  it('sells no disabled plan', () => {
    const lifetimeOnly = new BillingPolicy({
      billing: billing({ monthly: { enabled: false }, annual: { enabled: false } }),
    });
    expect(lifetimeOnly.offer('pro_monthly')).toBeUndefined();
    expect(lifetimeOnly.offer('pro_annual')).toBeUndefined();
    expect(lifetimeOnly.offer('lifetime')?.plan).toBe('lifetime');
    const yearlyOnly = new BillingPolicy({
      billing: resolveSiteConfig({ billing: { monthly: { enabled: false } } }).billing,
    });
    expect(yearlyOnly.offer('pro_monthly')).toBeUndefined();
    expect(yearlyOnly.offer('pro_annual')?.plan).toBe('pro_annual');
  });
});

describe('BillingPolicy.derive', () => {
  it('is free with no subscriptions', () => {
    expect(policy.derive([], false)).toEqual({ plan: 'free', activeThrough: null });
  });

  it('keeps a lifetime purchase whatever the subscriptions say', () => {
    expect(policy.derive([sub({ status: 'canceled' })], true)).toEqual({
      plan: 'lifetime',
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

  it('keeps access for a plan the site has since taken off sale', () => {
    const none = new BillingPolicy({
      billing: resolveSiteConfig({
        billing: { monthly: { enabled: false }, annual: { enabled: false } },
      }).billing,
    });
    expect(none.derive([sub({})], false).plan).toBe('pro_monthly');
    expect(none.derive([], true).plan).toBe('lifetime');
  });
});

describe('BillingPolicy.verdict', () => {
  const pro: Entitlement = { plan: 'pro_annual', activeThrough: day('2027-06-01') };
  const lapsed: Entitlement = { plan: 'pro_monthly', activeThrough: day('2026-11-30') };
  const lifetime: Entitlement = { plan: 'lifetime', activeThrough: null };

  it('lets a new learner buy any plan', () => {
    expect(open.verdict('pro_monthly', null, today, 0)).toBe('ok');
    expect(open.verdict('lifetime', null, today, 0)).toBe('ok');
  });

  it('sends a subscriber to the portal instead of a second subscription', () => {
    expect(open.verdict('pro_monthly', pro, today, 0)).toBe('already');
    expect(open.verdict('pro_annual', lapsed, today, 0)).toBe('ok');
  });

  it('lets a subscriber trade up to the lifetime plan', () => {
    expect(open.verdict('lifetime', pro, today, 0)).toBe('ok');
  });

  it('sells nothing more to a lifetime member', () => {
    expect(open.verdict('pro_monthly', lifetime, today, 0)).toBe('already');
    expect(open.verdict('lifetime', lifetime, today, 0)).toBe('already');
  });

  it('stops selling lifetime purchases at the seat limit', () => {
    expect(open.verdict('lifetime', null, today, SEATS - 1)).toBe('ok');
    expect(open.verdict('lifetime', null, today, SEATS)).toBe('sold_out');
    const three = new BillingPolicy({ billing: billing({ lifetime: { seats: 3 } }) });
    expect(three.verdict('lifetime', null, today, 2)).toBe('ok');
    expect(three.verdict('lifetime', null, today, 3)).toBe('sold_out');
  });

  it('never sells out a lifetime plan without a seat limit', () => {
    const unlimited = new BillingPolicy({
      billing: billing({ lifetime: { seats: null } }),
    });
    expect(unlimited.verdict('lifetime', null, today, 0)).toBe('ok');
    expect(unlimited.verdict('lifetime', null, today, 1_000_000)).toBe('ok');
  });
});

describe('BillingPolicy trial and seats', () => {
  const monthly = planOffer(billing(), 'pro_monthly');

  it('gives the trial only to someone who has never subscribed', () => {
    expect(policy.trialDays(monthly, false)).toBe(7);
    expect(policy.trialDays(monthly, true)).toBe(0);
    expect(policy.trialDays(planOffer(billing(), 'lifetime'), false)).toBe(0);
  });

  it('never counts seats below zero', () => {
    expect(open.seatsLeft(0)).toBe(SEATS);
    expect(open.seatsLeft(SEATS + 3)).toBe(0);
  });

  it('counts no limit as infinitely many seats', () => {
    const unlimited = new BillingPolicy({
      billing: billing({ lifetime: { seats: null } }),
    });
    expect(unlimited.seatsLeft(0)).toBe(Number.POSITIVE_INFINITY);
    expect(unlimited.seatsLeft(500)).toBe(Number.POSITIVE_INFINITY);
  });
});
