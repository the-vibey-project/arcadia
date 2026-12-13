// Stripe behind PaymentGatewayInterface. Prices are found by lookup key (learn_pro_monthly,
// ...), so the same code runs against the sandbox and live mode with no price IDs anywhere.
// A subscriber's plan is read from the price's product and interval: a price that stripe:setup
// replaced has lost its lookup key, but its members still hold that plan.
// Checkout never names payment methods: Stripe picks them from the Dashboard settings.
// Since API version 2025-03-31, a subscription's period lives on its items, so the dates
// come from the item that carries one of this site's prices.
import type Stripe from 'stripe';
import type {
  BillingUser,
  CheckoutRequest,
  GatewaySubscription,
  PaymentGatewayInterface,
} from '@arcadia/application';
import { isoDate, type IsoDate, type SubscriptionPlan } from '@arcadia/domain';
import { planOfPrice } from './stripe-plans';

/** Tags this site's sessions in the Dashboard, so checkout flows can be compared. */
export const INTEGRATION_ID = 'arcadia-checkout-qpvhrmzw';

/** The slice of the Stripe client this adapter calls, so tests can pass a double. */
export interface StripeBillingLike {
  customers: {
    create(params: Stripe.CustomerCreateParams): Promise<{ id: string }>;
  };
  checkout: {
    sessions: {
      create(params: Stripe.Checkout.SessionCreateParams): Promise<{ url: string | null }>;
    };
  };
  billingPortal: {
    sessions: {
      create(params: Stripe.BillingPortal.SessionCreateParams): Promise<{ url: string }>;
    };
  };
  subscriptions: {
    list(params: Stripe.SubscriptionListParams): Promise<{ data: Stripe.Subscription[] }>;
    update(id: string, params: Stripe.SubscriptionUpdateParams): Promise<unknown>;
  };
  prices: {
    list(params: Stripe.PriceListParams): Promise<{ data: { id: string }[] }>;
  };
}

const day = (unixSeconds: number): IsoDate =>
  isoDate(new Date(unixSeconds * 1000).toISOString().slice(0, 10));

export class StripeGateway implements PaymentGatewayInterface {
  private readonly prices = new Map<string, string>();

  /**
   * `automaticTax` turns on Stripe Tax for Checkout: it needs the account's head office and a
   * registration first, so the site keeps it off until STRIPE_TAX is `on` (wrangler.jsonc).
   * Checkout then collects a billing address and saves it on the customer, which is where Stripe
   * Tax looks for the learner's location.
   */
  constructor(
    private readonly stripe: StripeBillingLike,
    private readonly options: { readonly automaticTax?: boolean } = {},
  ) {}

  async createCustomer(user: BillingUser): Promise<string> {
    const customer = await this.stripe.customers.create({
      email: user.email,
      ...(user.name ? { name: user.name } : {}),
      // A fallback for reading the Dashboard; the site maps customers in its own table.
      metadata: { userId: user.id },
    });
    return customer.id;
  }

  async checkoutUrl(request: CheckoutRequest): Promise<string> {
    const price = await this.priceId(request.offer.lookupKey);
    const shared = {
      customer: request.customerId,
      client_reference_id: request.userId,
      line_items: [{ price, quantity: 1 }],
      success_url: request.successUrl,
      cancel_url: request.cancelUrl,
      integration_identifier: INTEGRATION_ID,
      ...(this.options.automaticTax
        ? {
            automatic_tax: { enabled: true },
            billing_address_collection: 'required' as const,
            customer_update: { address: 'auto' as const },
          }
        : {}),
    };
    const session = await this.stripe.checkout.sessions.create(
      request.offer.mode === 'subscription'
        ? {
            ...shared,
            mode: 'subscription',
            ...(request.trialDays > 0
              ? { subscription_data: { trial_period_days: request.trialDays } }
              : {}),
          }
        : { ...shared, mode: 'payment' },
    );
    if (!session.url) throw new Error('Stripe returned a Checkout session without a URL');
    return session.url;
  }

  async portalUrl(customerId: string, returnUrl: string): Promise<string> {
    const session = await this.stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });
    return session.url;
  }

  async subscriptions(customerId: string): Promise<readonly GatewaySubscription[]> {
    const { data } = await this.stripe.subscriptions.list({
      customer: customerId,
      status: 'all',
      limit: 100,
    });
    return data.flatMap((subscription) => {
      for (const item of subscription.items.data) {
        // By product and interval: a replaced price keeps them, not its lookup key.
        const plan = planOfPrice(item.price);
        if (plan === 'pro_monthly' || plan === 'pro_annual') {
          return [snapshot(subscription, item, plan)];
        }
      }
      // A subscription to something this site does not sell grants nothing here.
      return [];
    });
  }

  async endAtPeriodEnd(subscriptionId: string): Promise<void> {
    await this.stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
  }

  private async priceId(lookupKey: string): Promise<string> {
    const cached = this.prices.get(lookupKey);
    if (cached) return cached;
    const { data } = await this.stripe.prices.list({
      lookup_keys: [lookupKey],
      active: true,
      limit: 1,
    });
    const id = data[0]?.id;
    if (!id) throw new Error(`no active Stripe price has the lookup key ${lookupKey}`);
    this.prices.set(lookupKey, id);
    return id;
  }
}

function snapshot(
  subscription: Stripe.Subscription,
  item: Stripe.SubscriptionItem,
  plan: SubscriptionPlan,
): GatewaySubscription {
  return {
    id: subscription.id,
    plan,
    status: subscription.status,
    periodStart: day(item.current_period_start),
    periodEnd: day(item.current_period_end),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  };
}
