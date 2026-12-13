// Verifies a Stripe webhook and reduces it to a BillingEvent. Verification runs over the raw
// text body with the SubtleCrypto provider: Workers have no synchronous crypto, and parsing
// the JSON first would change the bytes that were signed.
//
// Each event is resolved through Stripe's own objects to the Customer it belongs to (a
// dispute through its charge, a Checkout payment through its line items), never through
// metadata, and the site maps that Customer to a learner in its own table.
import type Stripe from 'stripe';
import type { BillingEvent } from '@arcadia/application';
import type { PricedLike, StripeCatalogInterface } from './interfaces/stripe-plans.interface';

/** The slice of the Stripe client this adapter calls, so tests can pass a double. */
export interface StripeEventsLike {
  webhooks: {
    constructEventAsync(
      payload: string,
      header: string,
      secret: string,
      tolerance?: number,
      cryptoProvider?: Stripe.CryptoProvider,
    ): Promise<Stripe.Event>;
  };
  charges: {
    retrieve(id: string): Promise<{ customer: string | { id: string } | null }>;
  };
  checkout: {
    sessions: {
      listLineItems(
        id: string,
        params: Stripe.Checkout.SessionListLineItemsParams,
      ): Promise<{ data: { price: PricedLike | null }[] }>;
    };
  };
}

/** Every event type the webhook endpoint should send. Anything else is ignored. */
export const WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
  'charge.refunded',
  'charge.dispute.created',
  'radar.early_fraud_warning.created',
] as const;

type Expandable = string | { readonly id: string } | null | undefined;
const idOf = (value: Expandable): string | null =>
  typeof value === 'string' ? value : (value?.id ?? null);

/** Events that only mean "this customer's subscriptions may have changed". */
const CUSTOMER_EVENTS = new Set([
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
]);

export class StripeEventReader {
  constructor(
    private readonly stripe: StripeEventsLike,
    private readonly catalog: StripeCatalogInterface,
    private readonly secret: string,
    private readonly crypto: Stripe.CryptoProvider,
  ) {}

  /** Throws when the signature does not match: the caller answers 400. */
  async read(payload: string, signature: string): Promise<BillingEvent> {
    const event = await this.stripe.webhooks.constructEventAsync(
      payload,
      signature,
      this.secret,
      undefined,
      this.crypto,
    );
    return this.normalize(event);
  }

  async normalize(event: Stripe.Event): Promise<BillingEvent> {
    const base = { id: event.id, type: event.type };
    const ignored: BillingEvent = { kind: 'ignored', ...base };
    const object = event.data.object as { customer?: Expandable };

    if (CUSTOMER_EVENTS.has(event.type)) {
      const customerId = idOf(object.customer);
      return customerId ? { kind: 'customer_changed', ...base, customerId } : ignored;
    }
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        return this.checkout(event.data.object, base, ignored);
      case 'charge.refunded': {
        const charge = event.data.object;
        const customerId = idOf(charge.customer);
        const paymentId = idOf(charge.payment_intent);
        if (!customerId) return ignored;
        return paymentId
          ? { kind: 'payment_refunded', ...base, customerId, paymentId, fully: charge.refunded }
          : { kind: 'customer_changed', ...base, customerId };
      }
      case 'charge.dispute.created':
      case 'radar.early_fraud_warning.created': {
        const chargeId = idOf(event.data.object.charge);
        const customerId = chargeId
          ? idOf((await this.stripe.charges.retrieve(chargeId)).customer)
          : null;
        return customerId ? { kind: 'customer_changed', ...base, customerId } : ignored;
      }
      default:
        return ignored;
    }
  }

  private async checkout(
    session: Stripe.Checkout.Session,
    base: { id: string; type: string },
    ignored: BillingEvent,
  ): Promise<BillingEvent> {
    const customerId = idOf(session.customer);
    if (!customerId) return ignored;
    if (session.mode !== 'payment') return { kind: 'customer_changed', ...base, customerId };
    // A delayed payment method completes the session unpaid; async_payment_succeeded follows.
    const paymentId = idOf(session.payment_intent);
    if (session.payment_status !== 'paid' || !paymentId) return ignored;
    const { data } = await this.stripe.checkout.sessions.listLineItems(session.id, { limit: 10 });
    const lifetime = data.some(
      (line) => line.price !== null && this.catalog.planOfPrice(line.price) === 'lifetime',
    );
    return lifetime ? { kind: 'lifetime_paid', ...base, customerId, paymentId } : ignored;
  }
}
