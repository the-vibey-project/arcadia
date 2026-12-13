import type { PaidPlan, PlanOffer, SiteBilling } from '@arcadia/domain';

/** What a StripeCatalog is built from: the site's name and its `billing` settings. */
export interface StripeCatalogOptions {
  /** `SiteConfig['name']`: names the products and tags Checkout sessions. */
  readonly siteName: string;
  readonly billing: SiteBilling;
  /**
   * How Stripe reads a price: `exclusive` (the default) adds sales tax on top at checkout,
   * `inclusive` takes it out of the price shown.
   */
  readonly taxBehavior?: 'exclusive' | 'inclusive';
}

/** One Stripe Product, as stripe:setup creates it. */
export interface StripeProduct {
  /** Chosen, never generated, so a second stripe:setup run finds it instead of copying it. */
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly tax_code: string;
}

/** The fields of a Stripe price the catalog reads; `product` may be expanded or not. */
export interface PricedLike {
  readonly lookup_key?: string | null;
  readonly product?: string | { readonly id: string } | null;
  readonly recurring?: { readonly interval: string } | null;
}

/** This site's products and prices in Stripe, from its settings. */
export interface StripeCatalogInterface {
  /** The paid tier's product: the monthly and yearly prices belong to it. */
  readonly pro: StripeProduct;
  /** The lifetime plan's product: its one-time price belongs to it. */
  readonly lifetime: StripeProduct;
  /** ISO 4217, lower case, as Stripe writes it. */
  readonly currency: string;
  readonly taxBehavior: 'exclusive' | 'inclusive';
  /** Tags this site's Checkout sessions in the Dashboard, so checkout flows can be compared. */
  readonly integrationId: string;
  /** The plans on sale, in pricing-page order. */
  offers(): readonly PlanOffer[];
  /** The product a plan's price belongs to. */
  productOf(plan: PaidPlan): StripeProduct;
  /**
   * The plan a price sells, or undefined for anything this site does not sell. Every plan is
   * recognised, on sale or not: a member keeps a plan the site has since taken off sale.
   */
  planOfPrice(price: PricedLike): PaidPlan | undefined;
}
