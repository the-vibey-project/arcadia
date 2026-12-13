import type { PlanOffer } from '@arcadia/domain';

/** The fields of a Stripe Price this sync reads. */
export interface StripePriceLike {
  readonly id: string;
  readonly unit_amount: number | null;
  readonly currency: string;
  readonly active: boolean;
  readonly recurring: { readonly interval: string } | null;
  readonly tax_behavior?: string | null;
}

/** What the sync sends to create a price. */
export interface PriceCreate {
  readonly product: string;
  /** The site's `billing.currency`, lower case. */
  readonly currency: string;
  readonly unit_amount: number;
  readonly lookup_key: string;
  readonly recurring?: { readonly interval: NonNullable<PlanOffer['interval']> };
  readonly transfer_lookup_key?: boolean;
  /** `exclusive` (the default): Stripe Tax adds sales tax on top at checkout. */
  readonly tax_behavior: 'exclusive' | 'inclusive';
}

/** The slice of the Stripe client the sync needs, so tests pass a fake. */
export interface StripePricesLike {
  readonly prices: {
    list(params: { lookup_keys: string[]; limit: number }): Promise<{ data: StripePriceLike[] }>;
    create(params: PriceCreate): Promise<{ id: string }>;
    update(id: string, params: { active: boolean }): Promise<unknown>;
  };
}

export type PriceSyncOutcome = 'created' | 'kept' | 'replaced';

export interface StripePriceSyncInterface {
  /** Makes the offer's lookup key name an active price with the offer's amount and interval. */
  sync(offer: PlanOffer, productId: string): Promise<PriceSyncOutcome>;
}
