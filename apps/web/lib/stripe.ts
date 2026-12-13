// The Stripe client, gateway and webhook reader, built once per isolate from the Worker's
// secrets. Only the billing routes import this file, so only they bundle the Stripe SDK.
import { env } from 'cloudflare:workers';
import {
  createStripeClient,
  createWebhookCrypto,
  StripeCatalog,
  StripeEventReader,
  StripeGateway,
} from '@arcadia/infrastructure/stripe';
import { SITE } from './site';

/** Payments stay off until the restricted key is a secret; the routes then say so. */
export const paymentsReady = () => Boolean(env.STRIPE_RESTRICTED_KEY);

let client: ReturnType<typeof createStripeClient> | undefined;
let gateway: StripeGateway | undefined;

/** The site's products, prices, currency and tax code in Stripe, from arcadia.config.ts. */
const catalog = new StripeCatalog({ siteName: SITE.name, billing: SITE.billing });

function stripe() {
  client ??= createStripeClient(env.STRIPE_RESTRICTED_KEY, { name: SITE.name, url: SITE.origin });
  return client;
}

/** One per isolate: it caches each price's ID after the first lookup. */
export function stripeGateway(): StripeGateway {
  // Stripe Tax stays off until STRIPE_TAX is `on` (wrangler.jsonc): it needs the account's head
  // office and a registration first, or Checkout would fail or collect nothing.
  const tax: string = env.STRIPE_TAX;
  gateway ??= new StripeGateway(stripe(), catalog, { automaticTax: tax === 'on' });
  return gateway;
}

export const webhookReader = () =>
  new StripeEventReader(stripe(), catalog, env.STRIPE_WEBHOOK_SECRET, createWebhookCrypto());
