// What Pro costs and how long a payment keeps lessons open. Stripe is the record of what was
// paid; this decides what that payment is worth, so the rules are tested without Stripe.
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
import type {
  BillingPolicyInterface,
  PaidPlan,
  PlanOffer,
  PurchaseVerdict,
  SubscriptionSnapshot,
} from './interfaces/billing-policy.interface';

/** Founding Member passes ever sold, counting none that were refunded. */
export const FOUNDING_SEATS = 100;

export const PLAN_OFFERS: Readonly<Record<PaidPlan, PlanOffer>> = {
  pro_monthly: {
    plan: 'pro_monthly',
    lookupKey: 'learn_pro_monthly',
    mode: 'subscription',
    cents: 12000,
    interval: 'month',
    trialDays: 7,
  },
  pro_annual: {
    plan: 'pro_annual',
    lookupKey: 'learn_pro_annual',
    mode: 'subscription',
    cents: 120000,
    interval: 'year',
    trialDays: 7,
  },
  founding_lifetime: {
    plan: 'founding_lifetime',
    lookupKey: 'learn_founding_lifetime',
    mode: 'payment',
    cents: 480000,
    interval: null,
    trialDays: 0,
  },
};

const FREE: Entitlement = { plan: 'free', activeThrough: null };

export interface BillingOptions {
  /**
   * Whether the Founding Member pass is on sale (the site's FOUNDING_MEMBER flag). Closed
   * unless a caller opens it; a pass already bought keeps its access either way.
   */
  readonly foundingOpen?: boolean;
  readonly access?: AccessPolicyInterface;
}

export class BillingPolicy implements BillingPolicyInterface {
  readonly #access: AccessPolicyInterface;
  readonly #foundingOpen: boolean;

  constructor(options: BillingOptions = {}) {
    this.#access = options.access ?? new AccessPolicy();
    this.#foundingOpen = options.foundingOpen ?? false;
  }

  /** The offer for a plan that is on sale now; a closed or unknown plan has none. */
  offer(plan: string): PlanOffer | undefined {
    if (plan === 'founding_lifetime' && !this.#foundingOpen) return undefined;
    return Object.hasOwn(PLAN_OFFERS, plan) ? PLAN_OFFERS[plan as PaidPlan] : undefined;
  }

  derive(subscriptions: readonly SubscriptionSnapshot[], lifetime: boolean): Entitlement {
    if (lifetime) return { plan: 'founding_lifetime', activeThrough: null };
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
    if (current?.plan === 'founding_lifetime') return 'already';
    // A subscriber may still buy the lifetime pass; the subscription then ends with its period.
    if (plan === 'founding_lifetime') return this.seatsLeft(lifetimeSold) > 0 ? 'ok' : 'sold_out';
    // Switching monthly and annual is the Customer Portal's job, not a second subscription.
    return this.#access.hasPro(current, today) ? 'already' : 'ok';
  }

  trialDays(offer: PlanOffer, everSubscribed: boolean): number {
    return everSubscribed ? 0 : offer.trialDays;
  }

  seatsLeft(lifetimeSold: number): number {
    return Math.max(0, FOUNDING_SEATS - lifetimeSold);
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
