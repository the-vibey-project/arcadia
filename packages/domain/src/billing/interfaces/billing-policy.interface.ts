import type { IsoDate } from '../../shared/iso-date';
import type { Entitlement, Plan } from '../../access/interfaces/access-policy.interface';

export type PaidPlan = Exclude<Plan, 'free'>;
export type SubscriptionPlan = Extract<PaidPlan, 'pro_monthly' | 'pro_annual'>;

/** One thing the pricing page sells. */
export interface PlanOffer {
  readonly plan: PaidPlan;
  /** The Stripe Price's lookup key, so no price ID lives in code or configuration. */
  readonly lookupKey: string;
  readonly mode: 'subscription' | 'payment';
  /**
   * In the smallest unit of the site's currency (`billing.currency`: cents for USD), for the
   * pricing page and stripe:setup. The Stripe Price is what is actually charged.
   */
  readonly cents: number;
  readonly interval: 'month' | 'year' | null;
  /** Days free before the first charge, for someone who has never subscribed. */
  readonly trialDays: number;
}

/** One Stripe subscription, reduced to what access depends on. */
export interface SubscriptionSnapshot {
  readonly plan: SubscriptionPlan;
  /** Stripe's status: active, trialing, past_due, canceled, unpaid, incomplete, ... */
  readonly status: string;
  /** The day the current period began: the last renewal, which a failed payment leaves unpaid. */
  readonly periodStart: IsoDate;
  /** The last day the current period covers (the trial's last day while trialing). */
  readonly periodEnd: IsoDate;
}

/** Whether a learner may start a checkout for a plan. */
export type PurchaseVerdict = 'ok' | 'already' | 'sold_out';

export interface BillingPolicyInterface {
  /** The offer for untrusted input (a form field), or undefined when there is none. */
  offer(plan: string): PlanOffer | undefined;
  /** The access that a customer's subscriptions and lifetime purchase add up to. */
  derive(subscriptions: readonly SubscriptionSnapshot[], lifetime: boolean): Entitlement;
  verdict(
    plan: PaidPlan,
    current: Entitlement | null,
    today: IsoDate,
    lifetimeSold: number,
  ): PurchaseVerdict;
  /** Trial days for this checkout: none for anyone who has subscribed before. */
  trialDays(offer: PlanOffer, everSubscribed: boolean): number;
  /**
   * Lifetime purchases still on sale. `Infinity` when the site sets no limit
   * (`billing.lifetime.seats: null`), so the lifetime plan never sells out.
   */
  seatsLeft(lifetimeSold: number): number;
}
