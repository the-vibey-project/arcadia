// This site's products and prices in Stripe, from its settings (SiteConfig: `name` and
// `billing`), and which plan a Stripe price sells. Lookup keys find the current price at
// checkout, but stripe:setup moves a lookup key to a new price when an amount changes, and the
// old price, which existing members keep paying, is left with none. So a price is read by its
// product and interval, which never move; its lookup key is the fallback for a price made
// elsewhere.
//
// Product IDs come from `billing.lookupKeyPrefix`: `<prefix>` for the paid tier (monthly and
// yearly prices) and `<prefix>_lifetime` for the lifetime plan, e.g. `arcadia_pro` and
// `arcadia_pro_lifetime`. Two sites on one Stripe account therefore need different prefixes,
// and changing a prefix after launch orphans every existing price and subscription.
import { lookupKey, planOffers, type PaidPlan, type PlanOffer } from '@arcadia/domain';
import type {
  PricedLike,
  StripeCatalogInterface,
  StripeCatalogOptions,
  StripeProduct,
} from './interfaces/stripe-plans.interface';

export type {
  PricedLike,
  StripeCatalogInterface,
  StripeCatalogOptions,
  StripeProduct,
} from './interfaces/stripe-plans.interface';

/** `Olympus Academy` becomes `olympus-academy`; a name with no letters or digits, `site`. */
const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'site';

export class StripeCatalog implements StripeCatalogInterface {
  readonly pro: StripeProduct;
  readonly lifetime: StripeProduct;
  readonly currency: string;
  readonly taxBehavior: 'exclusive' | 'inclusive';
  readonly integrationId: string;
  readonly #offers: readonly PlanOffer[];
  readonly #lookupKeys: ReadonlyMap<string, PaidPlan>;

  constructor(options: StripeCatalogOptions) {
    const { billing, siteName } = options;
    const prefix = billing.lookupKeyPrefix;
    const tier = billing.tierName;
    const seats = billing.lifetime.seats;
    this.pro = {
      id: prefix,
      name: `${siteName} ${tier}`,
      description: `Every lesson of every course on ${siteName}, with slides, practice and narration.`,
      tax_code: billing.taxCode,
    };
    this.lifetime = {
      id: `${prefix}_lifetime`,
      name: `${siteName} ${billing.lifetime.name}`,
      description:
        seats === null
          ? `${tier} for good, with one payment.`
          : `${tier} for good, for the first ${String(seats)} members.`,
      tax_code: billing.taxCode,
    };
    this.currency = billing.currency.toLowerCase();
    this.taxBehavior = options.taxBehavior ?? 'exclusive';
    this.integrationId = `${slug(siteName)}-checkout`;
    this.#offers = planOffers(billing);
    this.#lookupKeys = new Map<string, PaidPlan>([
      [lookupKey(prefix, 'monthly'), 'pro_monthly'],
      [lookupKey(prefix, 'annual'), 'pro_annual'],
      [lookupKey(prefix, 'lifetime'), 'lifetime'],
    ]);
  }

  offers(): readonly PlanOffer[] {
    return this.#offers;
  }

  productOf(plan: PaidPlan): StripeProduct {
    return plan === 'lifetime' ? this.lifetime : this.pro;
  }

  planOfPrice(price: PricedLike): PaidPlan | undefined {
    const product = typeof price.product === 'string' ? price.product : price.product?.id;
    const interval = price.recurring?.interval ?? null;
    if (product === this.pro.id && interval === 'month') return 'pro_monthly';
    if (product === this.pro.id && interval === 'year') return 'pro_annual';
    if (product === this.lifetime.id && interval === null) return 'lifetime';
    return price.lookup_key ? this.#lookupKeys.get(price.lookup_key) : undefined;
  }
}
