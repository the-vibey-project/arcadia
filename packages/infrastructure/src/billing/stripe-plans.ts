// Which plan a Stripe price sells. Lookup keys find the current price at checkout, but
// stripe:setup moves a lookup key to a new price when an amount changes, and the old price,
// which existing members keep paying, is left with none. So a price is read by its product
// and interval, which never move; its lookup key is the fallback for a price made elsewhere.
import { PLAN_OFFERS, type PaidPlan, type PlanOffer } from '@arcadia/domain';

/** This site's Stripe products. Their IDs are chosen by stripe:setup, never generated. */
/**
 * Stripe Tax's product tax code for both products: On demand Online Courses, written material
 * content (viewable or viewable and downloadable). Chosen from Stripe's
 * list (https://docs.stripe.com/tax/tax-codes); his tax advisor has the final word.
 */
export const PRO_TAX_CODE = 'txcd_20060358';

export const STRIPE_PRODUCTS = {
  learn_pro: {
    name: 'Arcadia Pro',
    description: 'Every lesson in both wings, with slides, practice and narration.',
    tax_code: PRO_TAX_CODE,
  },
  learn_founding_member: {
    name: 'Arcadia Founding Member',
    description: 'Pro for good, for the first 100 members.',
    tax_code: PRO_TAX_CODE,
  },
} as const;

export type StripeProductId = keyof typeof STRIPE_PRODUCTS;

/** The product a plan's price belongs to. */
export const productOf = (offer: PlanOffer): StripeProductId =>
  offer.plan === 'founding_lifetime' ? 'learn_founding_member' : 'learn_pro';

/** The fields of a Stripe price this mapping reads; `product` may be expanded or not. */
export interface PricedLike {
  readonly lookup_key?: string | null;
  readonly product?: string | { readonly id: string } | null;
  readonly recurring?: { readonly interval: string } | null;
}

const OFFERS = Object.values(PLAN_OFFERS);

/** The plan a price sells, or undefined for anything this site does not sell. */
export function planOfPrice(price: PricedLike): PaidPlan | undefined {
  const product = typeof price.product === 'string' ? price.product : price.product?.id;
  const interval = price.recurring?.interval ?? null;
  const byProduct = OFFERS.find((o) => productOf(o) === product && o.interval === interval);
  if (byProduct) return byProduct.plan;
  return OFFERS.find((o) => price.lookup_key && o.lookupKey === price.lookup_key)?.plan;
}
