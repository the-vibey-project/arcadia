import { describe, expect, it } from 'vitest';
import { resolveSiteConfig, type SiteConfigInput } from '@arcadia/domain';
import {
  annualSaving,
  billingPolicy,
  listOf,
  OFFERS,
  planName,
  refundableNames,
  renewalNotice,
  seatsLine,
  soldOutNotice,
  subscriptionNames,
  subscriptionOffers,
  trialDaysOf,
} from '../lib/plans';

const billing = (over: NonNullable<SiteConfigInput['billing']> = {}) =>
  resolveSiteConfig({ billing: over }).billing;
const NO_SUBSCRIPTIONS = { monthly: { enabled: false }, annual: { enabled: false } };

describe('the plans on sale', () => {
  it('are the site’s: monthly and yearly, the lifetime plan off', () => {
    expect(OFFERS.map((o) => o.plan)).toEqual(['pro_monthly', 'pro_annual']);
    expect(billingPolicy().offer('lifetime')).toBeUndefined();
    expect(billingPolicy(billing({ lifetime: { enabled: true } })).offer('lifetime')?.cents).toBe(
      36000,
    );
  });

  it('are named from the tier and the lifetime plan', () => {
    expect(planName('pro_monthly')).toBe('Pro monthly');
    expect(planName('pro_annual')).toBe('Pro yearly');
    expect(planName('lifetime')).toBe('Lifetime');
    const plus = billing({ tierName: 'Plus', lifetime: { name: 'Patron' } });
    expect(planName('pro_annual', plus)).toBe('Plus yearly');
    expect(planName('lifetime', plus)).toBe('Patron');
  });
});

describe('listOf', () => {
  it('joins names as a sentence does', () => {
    expect(listOf([])).toBe('');
    expect(listOf(['A'])).toBe('A');
    expect(listOf(['A', 'B'])).toBe('A and B');
    expect(listOf(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

describe('subscriptions', () => {
  it('lists only those on sale', () => {
    expect(subscriptionNames()).toBe('Pro monthly and Pro yearly');
    expect(subscriptionNames(billing({ monthly: { enabled: false } }))).toBe('Pro yearly');
    expect(subscriptionOffers(billing(NO_SUBSCRIPTIONS))).toEqual([]);
    expect(subscriptionNames(billing(NO_SUBSCRIPTIONS))).toBe('');
  });

  it('takes the trial of the first subscription on sale', () => {
    expect(trialDaysOf()).toBe(7);
    const yearly = billing({
      monthly: { enabled: false, trialDays: 3 },
      annual: { trialDays: 14 },
    });
    expect(trialDaysOf(yearly)).toBe(14);
    expect(
      trialDaysOf(billing({ ...NO_SUBSCRIPTIONS, monthly: { enabled: false, trialDays: 5 } })),
    ).toBe(5);
  });

  it('says how they renew, with the trial only when there is one', () => {
    expect(renewalNotice()).toBe(
      'Pro monthly and Pro yearly renew automatically until you cancel; on your first subscription, the 7-day trial ends before the first charge.',
    );
    expect(renewalNotice(billing({ annual: { enabled: false }, monthly: { trialDays: 0 } }))).toBe(
      'Pro monthly renews automatically until you cancel.',
    );
    expect(renewalNotice(billing(NO_SUBSCRIPTIONS))).toBe('');
  });

  it('works out what yearly saves against monthly, when both are on sale and it saves', () => {
    expect(annualSaving()).toBe(16);
    expect(annualSaving(billing({ monthly: { enabled: false } }))).toBeNull();
    expect(annualSaving(billing({ annual: { enabled: false } }))).toBeNull();
    expect(annualSaving(billing({ annual: { amount: 14400 } }))).toBeNull();
  });
});

describe('the lifetime plan', () => {
  it('names its seats only when it has a limit', () => {
    expect(seatsLine()).toBe('for the first 100 members');
    expect(seatsLine(billing({ lifetime: { seats: null } }))).toBeNull();
  });

  it('says it sold out, and what is still open', () => {
    expect(soldOutNotice()).toBe(
      'All 100 Lifetime purchases are taken. Pro monthly and Pro yearly are still open.',
    );
    expect(soldOutNotice(billing({ monthly: { enabled: false } }))).toBe(
      'All 100 Lifetime purchases are taken. Pro yearly is still open.',
    );
    expect(soldOutNotice(billing({ ...NO_SUBSCRIPTIONS, lifetime: { seats: null } }))).toBe(
      'Lifetime is sold out.',
    );
  });

  it('shares the refund window with the yearly plan, those on sale', () => {
    expect(refundableNames()).toBe('Pro yearly');
    expect(refundableNames(billing({ lifetime: { enabled: true, name: 'Founders' } }))).toBe(
      'Pro yearly and Founders',
    );
    expect(refundableNames(billing({ annual: { enabled: false } }))).toBe('');
  });
});
