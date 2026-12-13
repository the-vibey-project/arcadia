// What the paid tier costs and how long a payment keeps lessons open. Stripe is the record of
// what was paid; this decides what that payment is worth, so the rules are tested without
// Stripe. What is on sale, and at what price, is the site's `billing` setting (SiteConfig).
//
// Access runs through the last day paid for, never beyond it: a trial through its last day,
// a renewed period through its end, and a renewal whose payment failed (past_due) only
// through the day that unpaid period began. A cancellation takes effect when the period
// ends, because Stripe keeps the subscription active until then.
import { AccessPolicy } from '../access/access-policy';
import type {
  AccessPolicyInterface,
  Entitlement,
} from '../access/interfaces/access-policy.interface';
import type { IsoDate } from '../shared/iso-date';
import type { SiteConfig } from '../site/interfaces/site-config.interface';
import { DEFAULT_SITE_CONFIG, lookupKey } from '../site/site-config';
import type {
  BillingPolicyInterface,
  PaidPlan,
  PlanOffer,
  PurchaseVerdict,
  SubscriptionSnapshot,
} from './interfaces/billing-policy.interface';

/** The site's prices and plans: `SiteConfig['billing']`. */
export type SiteBilling = SiteConfig['billing'];

/**
 * What a plan would sell for under these settings, whether or not it is on sale. Stripe reads
 * (stripe-plans.ts) need every plan: a member who bought a plan since taken off sale keeps it.
 */
export function planOffer(billing: SiteBilling, plan: PaidPlan): PlanOffer {
  const prefix = billing.lookupKeyPrefix;
  switch (plan) {
    case 'pro_monthly':
      return {
        plan,
        lookupKey: lookupKey(prefix, 'monthly'),
        mode: 'subscription',
        cents: billing.monthly.amount,
        interval: 'month',
        trialDays: billing.monthly.trialDays,
      };
    case 'pro_annual':
      return {
        plan,
        lookupKey: lookupKey(prefix, 'annual'),
        mode: 'subscription',
        cents: billing.annual.amount,
        interval: 'year',
        trialDays: billing.annual.trialDays,
      };
    case 'lifetime':
      return {
        plan,
        lookupKey: lookupKey(prefix, 'lifetime'),
        mode: 'payment',
        cents: billing.lifetime.amount,
        interval: null,
        trialDays: 0,
      };
  }
}

const PLANS: readonly {
  readonly plan: PaidPlan;
  readonly key: 'monthly' | 'annual' | 'lifetime';
}[] = [
  { plan: 'pro_monthly', key: 'monthly' },
  { plan: 'pro_annual', key: 'annual' },
  { plan: 'lifetime', key: 'lifetime' },
];

/** The plans on sale, in pricing-page order (monthly, yearly, lifetime): a disabled one has none. */
export function planOffers(billing: SiteBilling): readonly PlanOffer[] {
  return PLANS.filter(({ key }) => billing[key].enabled).map(({ plan }) =>
    planOffer(billing, plan),
  );
}

const FREE: Entitlement = { plan: 'free', activeThrough: null };

export interface BillingOptions {
  /**
   * The site's prices and plans (`SITE.billing` in the web app). Left out, the defaults in
   * DEFAULT_SITE_CONFIG, where the lifetime plan is off sale. A plan taken off sale keeps the
   * access of everyone who already bought it: only `offer()` and checkout change.
   */
  readonly billing?: SiteBilling;
  readonly access?: AccessPolicyInterface;
}

export class BillingPolicy implements BillingPolicyInterface {
  readonly #access: AccessPolicyInterface;
  readonly #offers: ReadonlyMap<string, PlanOffer>;
  readonly #seats: number | null;

  constructor(options: BillingOptions = {}) {
    const billing = options.billing ?? DEFAULT_SITE_CONFIG.billing;
    this.#access = options.access ?? new AccessPolicy();
    this.#offers = new Map<string, PlanOffer>(
      planOffers(billing).map((offer) => [offer.plan, offer]),
    );
    this.#seats = billing.lifetime.seats;
  }

  /** The offer for a plan that is on sale now; a disabled or unknown plan has none. */
  offer(plan: string): PlanOffer | undefined {
    return this.#offers.get(plan);
  }

  derive(subscriptions: readonly SubscriptionSnapshot[], lifetime: boolean): Entitlement {
    if (lifetime) return { plan: 'lifetime', activeThrough: null };
    let best: Entitlement = FREE;
    for (const subscription of subscriptions) {
      const through = paidThrough(subscription);
      if (through !== null && (best.activeThrough === null || through > best.activeThrough)) {
        best = { plan: subscription.plan, activeThrough: through };
      }
    }
    return best;
  }

  verdict(
    plan: PaidPlan,
    current: Entitlement | null,
    today: IsoDate,
    lifetimeSold: number,
  ): PurchaseVerdict {
    if (current?.plan === 'lifetime') return 'already';
    // A subscriber may still buy the lifetime plan; the subscription then ends with its period.
    if (plan === 'lifetime') return this.seatsLeft(lifetimeSold) > 0 ? 'ok' : 'sold_out';
    // Switching monthly and annual is the Customer Portal's job, not a second subscription.
    return this.#access.hasPro(current, today) ? 'already' : 'ok';
  }

  trialDays(offer: PlanOffer, everSubscribed: boolean): number {
    return everSubscribed ? 0 : offer.trialDays;
  }

  seatsLeft(lifetimeSold: number): number {
    if (this.#seats === null) return Infinity;
    return Math.max(0, this.#seats - lifetimeSold);
  }
}

function paidThrough(subscription: SubscriptionSnapshot): IsoDate | null {
  switch (subscription.status) {
    case 'active':
    case 'trialing':
      return subscription.periodEnd;
    case 'past_due':
      return subscription.periodStart;
    default:
      // canceled, unpaid, incomplete, incomplete_expired, paused: nothing is paid for.
      return null;
  }
}
