// Keeps each plan's Stripe price in line with BillingPolicy. Prices are immutable in Stripe, so
// a changed amount or interval means a new price: the lookup key moves to it
// (`transfer_lookup_key`) and the old one is deactivated. The new price is created first, so a
// failure between the two calls never leaves the key without an active price. Subscriptions
// already on the old price keep it, and keep their plan: a subscriber's plan is read from the
// price's product and interval (stripe-plans.ts), which a replacement leaves alone. Only new
// checkouts see the new price.
import type { PlanOffer } from '@arcadia/domain';
import type {
  PriceSyncOutcome,
  StripePriceLike,
  StripePricesLike,
  StripePriceSyncInterface,
} from './interfaces/stripe-price-sync.interface';

export type {
  PriceCreate,
  PriceSyncOutcome,
  StripePriceLike,
  StripePricesLike,
  StripePriceSyncInterface,
} from './interfaces/stripe-price-sync.interface';

/** Prices are before sales tax: Stripe Tax adds it on top at checkout. */
export const TAX_BEHAVIOR = 'exclusive';

const matches = (price: StripePriceLike, offer: PlanOffer) =>
  price.active &&
  price.unit_amount === offer.cents &&
  price.currency === 'usd' &&
  (price.recurring?.interval ?? null) === offer.interval &&
  price.tax_behavior === TAX_BEHAVIOR;

export class StripePriceSync implements StripePriceSyncInterface {
  constructor(private readonly stripe: StripePricesLike) {}

  async sync(offer: PlanOffer, productId: string): Promise<PriceSyncOutcome> {
    const { data } = await this.stripe.prices.list({ lookup_keys: [offer.lookupKey], limit: 1 });
    const existing = data[0];
    if (existing && matches(existing, offer)) return 'kept';
    await this.stripe.prices.create({
      product: productId,
      currency: 'usd',
      unit_amount: offer.cents,
      lookup_key: offer.lookupKey,
      tax_behavior: TAX_BEHAVIOR,
      ...(offer.interval ? { recurring: { interval: offer.interval } } : {}),
      ...(existing ? { transfer_lookup_key: true } : {}),
    });
    if (!existing) return 'created';
    await this.stripe.prices.update(existing.id, { active: false });
    return 'replaced';
  }
}
