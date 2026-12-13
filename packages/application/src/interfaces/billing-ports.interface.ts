import type {
  AccountIdentity,
  Entitlement,
  Instant,
  IsoDate,
  PlanOffer,
  SubscriptionSnapshot,
} from '@arcadia/domain';

/** The signed-in learner, as billing needs them. */
export interface BillingUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

export interface CheckoutRequest {
  readonly customerId: string;
  readonly userId: string;
  readonly offer: PlanOffer;
  readonly trialDays: number;
  readonly successUrl: string;
  readonly cancelUrl: string;
}

export interface GatewaySubscription extends SubscriptionSnapshot {
  readonly id: string;
  readonly cancelAtPeriodEnd: boolean;
}

/** Stripe, as the use cases need it. Stripe's own types stay in the adapter. */
export interface PaymentGatewayInterface {
  createCustomer(user: BillingUser): Promise<string>;
  /** A hosted Checkout page for one offer. */
  checkoutUrl(request: CheckoutRequest): Promise<string>;
  /** A Customer Portal session: change plan, update the card, cancel, see invoices. */
  portalUrl(customerId: string, returnUrl: string): Promise<string>;
  /** Every subscription the customer has had, ended ones included. */
  subscriptions(customerId: string): Promise<readonly GatewaySubscription[]>;
  /** Cancels when the paid period ends, never sooner. */
  endAtPeriodEnd(subscriptionId: string): Promise<void>;
}

/** D1: who is which Stripe customer, what each learner may open, and what was processed. */
/** Who a signed-in learner is, as far as a paid-access list cares: email and linked sign-ins. */
export interface AccountIdentityReaderInterface {
  identity(userId: string): Promise<AccountIdentity | null>;
}

export interface BillingStoreInterface {
  customerOf(userId: string): Promise<string | null>;
  userOf(customerId: string): Promise<string | null>;
  /** Keeps the first link when two requests race; read customerOf afterwards. */
  linkCustomer(userId: string, customerId: string, at: Instant): Promise<void>;
  entitlement(userId: string): Promise<Entitlement | null>;
  setEntitlement(userId: string, entitlement: Entitlement, at: Instant): Promise<void>;
  hasLifetime(userId: string): Promise<boolean>;
  /** Idempotent: the same payment granted twice is one pass. */
  grantLifetime(userId: string, paymentId: string, at: Instant): Promise<void>;
  revokeLifetime(paymentId: string, at: Instant): Promise<void>;
  /** Lifetime purchases sold and not refunded. */
  lifetimeSold(): Promise<number>;
  seen(eventId: string): Promise<boolean>;
  remember(eventId: string, type: string, at: Instant): Promise<void>;
}

/**
 * A verified Stripe event, reduced to what changes access. Every event names the Stripe
 * customer it belongs to; the store maps that customer to a learner.
 */
export type BillingEvent =
  | { readonly kind: 'ignored'; readonly id: string; readonly type: string }
  | {
      /** Subscription, invoice, checkout, dispute or fraud warning: re-read the customer. */
      readonly kind: 'customer_changed';
      readonly id: string;
      readonly type: string;
      readonly customerId: string;
    }
  | {
      readonly kind: 'lifetime_paid';
      readonly id: string;
      readonly type: string;
      readonly customerId: string;
      readonly paymentId: string;
    }
  | {
      readonly kind: 'payment_refunded';
      readonly id: string;
      readonly type: string;
      readonly customerId: string;
      readonly paymentId: string;
      readonly fully: boolean;
    };

export type BillingOutcome = 'synced' | 'ignored' | 'duplicate' | 'unknown_customer';

export type CheckoutResult =
  | { readonly status: 'redirect'; readonly url: string }
  | { readonly status: 'unknown_plan' | 'already' | 'sold_out' };

export interface AccountPlan {
  readonly entitlement: Entitlement;
  /** Whether lessons beyond the free chapters open today. */
  readonly pro: boolean;
  /** Whether a Stripe customer exists, so the Customer Portal has something to show. */
  readonly billing: boolean;
}

/** A premium lesson's body, opened only after the entitlement check. */
export interface PremiumLessonsInterface<Body> {
  open(lessonId: string): Promise<Body | null>;
}

export type PremiumLessonResult<Body> =
  | { readonly status: 'sign_in' | 'locked' | 'not_found' }
  | { readonly status: 'ok'; readonly body: Body };

export interface BillingClockInterface {
  today(): IsoDate;
  now(): Instant;
}
