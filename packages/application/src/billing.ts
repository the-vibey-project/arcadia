// Use cases for paying and for what payment opens. Stripe holds the money and the
// subscriptions; D1 holds a derived copy of each learner's access, rebuilt from Stripe on
// every event, so a missed, repeated or out-of-order webhook cannot leave access wrong for
// longer than the next event. Fulfilment happens here, from webhooks, never on the page a
// learner lands on after paying: they may close the tab first.
import {
  AccessPolicy,
  BillingPolicy,
  type AccessPolicyInterface,
  type BillingPolicyInterface,
} from '@arcadia/domain';
import type {
  AccountPlan,
  BillingClockInterface,
  BillingEvent,
  BillingOutcome,
  BillingStoreInterface,
  BillingUser,
  CheckoutResult,
  PaymentGatewayInterface,
  PremiumLessonResult,
  PremiumLessonsInterface,
} from './interfaces/billing-ports.interface';

/** Statuses whose subscription would still charge or still grant access. */
const LIVE = new Set(['active', 'trialing', 'past_due']);

export class StartCheckout {
  /**
   * `policy` decides what is on sale: build it from the site's settings
   * (`new BillingPolicy({ billing: SITE.billing })`), so checkout sells exactly what the
   * pricing page shows.
   */
  constructor(
    private readonly store: BillingStoreInterface,
    private readonly gateway: PaymentGatewayInterface,
    private readonly clock: BillingClockInterface,
    private readonly policy: BillingPolicyInterface,
  ) {}

  /** `origin` is the site's own origin; Stripe sends the learner back there. */
  async run(input: { user: BillingUser; plan: string; origin: string }): Promise<CheckoutResult> {
    const offer = this.policy.offer(input.plan);
    if (!offer) return { status: 'unknown_plan' };
    const current = await this.store.entitlement(input.user.id);
    const sold = offer.plan === 'lifetime' ? await this.store.lifetimeSold() : 0;
    const verdict = this.policy.verdict(offer.plan, current, this.clock.today(), sold);
    if (verdict !== 'ok') return { status: verdict };

    const customerId = await this.customer(input.user);
    const everSubscribed =
      offer.mode === 'subscription' && (await this.gateway.subscriptions(customerId)).length > 0;
    const url = await this.gateway.checkoutUrl({
      customerId,
      userId: input.user.id,
      offer,
      trialDays: this.policy.trialDays(offer, everSubscribed),
      successUrl: `${input.origin}/account?checkout=success`,
      cancelUrl: `${input.origin}/pricing?checkout=cancelled`,
    });
    return { status: 'redirect', url };
  }

  private async customer(user: BillingUser): Promise<string> {
    const existing = await this.store.customerOf(user.id);
    if (existing) return existing;
    const created = await this.gateway.createCustomer(user);
    await this.store.linkCustomer(user.id, created, this.clock.now());
    // Two tabs may race; the first link wins and the other customer simply goes unused.
    return (await this.store.customerOf(user.id)) ?? created;
  }
}

export class OpenBillingPortal {
  constructor(
    private readonly store: BillingStoreInterface,
    private readonly gateway: PaymentGatewayInterface,
  ) {}

  /** The portal's address, or null for a learner who has never paid. */
  async run(userId: string, returnUrl: string): Promise<string | null> {
    const customerId = await this.store.customerOf(userId);
    return customerId ? this.gateway.portalUrl(customerId, returnUrl) : null;
  }
}

export class HandleBillingEvent {
  constructor(
    private readonly store: BillingStoreInterface,
    private readonly gateway: PaymentGatewayInterface,
    private readonly clock: BillingClockInterface,
    private readonly policy: BillingPolicyInterface = new BillingPolicy(),
  ) {}

  async run(event: BillingEvent): Promise<BillingOutcome> {
    if (await this.store.seen(event.id)) return 'duplicate';
    const outcome = await this.apply(event);
    // Only after the work: an event that failed half-way is retried by Stripe in full.
    await this.store.remember(event.id, event.type, this.clock.now());
    return outcome;
  }

  private async apply(event: BillingEvent): Promise<BillingOutcome> {
    if (event.kind === 'ignored') return 'ignored';
    const userId = await this.store.userOf(event.customerId);
    // A customer this site never created (one made by hand in the Dashboard, say).
    if (!userId) return 'unknown_customer';
    if (event.kind === 'lifetime_paid') {
      await this.store.grantLifetime(userId, event.paymentId, this.clock.now());
      await this.endSubscriptions(event.customerId);
    }
    if (event.kind === 'payment_refunded' && event.fully) {
      await this.store.revokeLifetime(event.paymentId, this.clock.now());
    }
    await this.sync(userId, event.customerId);
    return 'synced';
  }

  /** A lifetime member pays once; any subscription they still have ends with its period. */
  private async endSubscriptions(customerId: string): Promise<void> {
    for (const subscription of await this.gateway.subscriptions(customerId)) {
      if (LIVE.has(subscription.status) && !subscription.cancelAtPeriodEnd) {
        await this.gateway.endAtPeriodEnd(subscription.id);
      }
    }
  }

  private async sync(userId: string, customerId: string): Promise<void> {
    const subscriptions = await this.gateway.subscriptions(customerId);
    const lifetime = await this.store.hasLifetime(userId);
    const entitlement = this.policy.derive(subscriptions, lifetime);
    await this.store.setEntitlement(userId, entitlement, this.clock.now());
  }
}

export class DescribeAccountPlan {
  constructor(
    private readonly store: BillingStoreInterface,
    private readonly clock: BillingClockInterface,
    private readonly access: AccessPolicyInterface = new AccessPolicy(),
  ) {}

  async run(userId: string): Promise<AccountPlan> {
    const stored = await this.store.entitlement(userId);
    const entitlement = stored ?? { plan: 'free', activeThrough: null };
    return {
      entitlement,
      pro: this.access.hasPro(stored, this.clock.today()),
      billing: (await this.store.customerOf(userId)) !== null,
    };
  }
}

/** Where a premium lesson's compiled body lives in the private bucket. */
export const premiumLessonKey = (lessonId: string) => `lessons/${lessonId}.json`;

/** `book/chapter/lesson`, each a slug: anything else never reaches the bucket. */
const LESSON_ID = /^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/;
export const isLessonId = (lessonId: string) => LESSON_ID.test(lessonId);

export class ReadPremiumLesson<Body> {
  constructor(
    private readonly store: BillingStoreInterface,
    private readonly lessons: PremiumLessonsInterface<Body>,
    private readonly clock: BillingClockInterface,
    private readonly access: AccessPolicyInterface = new AccessPolicy(),
  ) {}

  async run(input: {
    lessonId: string;
    userId: string | null;
  }): Promise<PremiumLessonResult<Body>> {
    if (!isLessonId(input.lessonId)) return { status: 'not_found' };
    if (!input.userId) return { status: 'sign_in' };
    const entitlement = await this.store.entitlement(input.userId);
    if (!this.access.hasPro(entitlement, this.clock.today())) return { status: 'locked' };
    const body = await this.lessons.open(input.lessonId);
    return body === null ? { status: 'not_found' } : { status: 'ok', body };
  }
}
