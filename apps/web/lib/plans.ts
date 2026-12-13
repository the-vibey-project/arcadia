// What the site sells, as its pages and its checkout name it: the plans on sale, from the
// billing settings in arcadia.config.ts (SITE.billing). Pure and fixed at build time, so the
// prerendered pricing page, the legal pages and the checkout route always agree.
import {
  BillingPolicy,
  planOffers,
  type PaidPlan,
  type PlanOffer,
  type SiteBilling,
} from '@arcadia/domain';
import { SITE } from './site';

/** The plans on sale, in pricing-page order (monthly, yearly, lifetime). */
export const OFFERS: readonly PlanOffer[] = planOffers(SITE.billing);

/** What checkout may sell: exactly the plans the pricing page shows. */
export const billingPolicy = (billing: SiteBilling = SITE.billing) =>
  new BillingPolicy({ billing });

/** A paid plan as learners read it: "Pro monthly", "Pro yearly", or the lifetime plan's name. */
export function planName(plan: PaidPlan, billing: SiteBilling = SITE.billing): string {
  switch (plan) {
    case 'pro_monthly':
      return `${billing.tierName} monthly`;
    case 'pro_annual':
      return `${billing.tierName} yearly`;
    case 'lifetime':
      return billing.lifetime.name;
  }
}

/** "A", "A and B", "A, B and C"; empty for none. */
export function listOf(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.slice(-1).join('')}`;
}

/** The subscriptions on sale. */
export const subscriptionOffers = (billing: SiteBilling = SITE.billing): readonly PlanOffer[] =>
  planOffers(billing).filter((offer) => offer.mode === 'subscription');

/** The subscriptions on sale by name, "Pro monthly and Pro yearly"; empty when none is. */
export const subscriptionNames = (billing: SiteBilling = SITE.billing): string =>
  listOf(subscriptionOffers(billing).map((offer) => planName(offer.plan, billing)));

/**
 * The free days before a first subscription's first charge: those of the first subscription
 * on sale (monthly before yearly), else the monthly plan's setting.
 */
export const trialDaysOf = (billing: SiteBilling = SITE.billing): number =>
  subscriptionOffers(billing)[0]?.trialDays ?? billing.monthly.trialDays;

/**
 * What a year of monthly costs against the yearly price, as a whole percentage rounded down.
 * Null unless both are on sale and yearly costs less.
 */
export function annualSaving(billing: SiteBilling = SITE.billing): number | null {
  if (!billing.monthly.enabled || !billing.annual.enabled) return null;
  const saving = Math.floor((1 - billing.annual.amount / (billing.monthly.amount * 12)) * 100);
  return saving > 0 ? saving : null;
}

/** "for the first 100 members" for a limited lifetime plan; null when it has no seat limit. */
export const seatsLine = (billing: SiteBilling = SITE.billing): string | null =>
  billing.lifetime.seats === null
    ? null
    : `for the first ${String(billing.lifetime.seats)} members`;

/**
 * The pricing page's renewal sentence, "Pro monthly and Pro yearly renew automatically until
 * you cancel; on your first subscription, the 7-day trial ends before the first charge.", or
 * empty when no subscription is on sale.
 */
export function renewalNotice(billing: SiteBilling = SITE.billing): string {
  const count = subscriptionOffers(billing).length;
  if (count === 0) return '';
  const trial = trialDaysOf(billing);
  const trialPart =
    trial > 0
      ? `; on your first subscription, the ${String(trial)}-day trial ends before the first charge`
      : '';
  const verb = count > 1 ? 'renew' : 'renews';
  return `${subscriptionNames(billing)} ${verb} automatically until you cancel${trialPart}.`;
}

/**
 * What checkout says when the lifetime plan's seats are gone: "All 100 Lifetime purchases are
 * taken. Pro monthly and Pro yearly are still open." A plan with no seat limit never sells out.
 */
export function soldOutNotice(billing: SiteBilling = SITE.billing): string {
  const { name, seats } = billing.lifetime;
  const taken =
    seats === null ? `${name} is sold out.` : `All ${String(seats)} ${name} purchases are taken.`;
  const open = subscriptionNames(billing);
  if (open === '') return taken;
  return `${taken} ${open} ${subscriptionOffers(billing).length > 1 ? 'are' : 'is'} still open.`;
}

/**
 * The plans whose first payment the refund window covers, by name: the yearly subscription and
 * the lifetime plan, those on sale ("Pro yearly and Lifetime"); empty when neither is.
 */
export const refundableNames = (billing: SiteBilling = SITE.billing): string =>
  listOf(
    planOffers(billing)
      .filter((offer) => offer.plan !== 'pro_monthly')
      .map((offer) => planName(offer.plan, billing)),
  );
