// The one place a Stripe client is built. On Workers it must use fetch and SubtleCrypto: the
// SDK's Node defaults (node:http, synchronous HMAC) do not exist there.
import Stripe from 'stripe';

/** How the site introduces itself to Stripe: its name and production origin (SiteConfig). */
export interface StripeAppInfo {
  readonly name: string;
  readonly url: string;
}

export function createStripeClient(apiKey: string, appInfo: StripeAppInfo): Stripe {
  return new Stripe(apiKey, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
    appInfo: { name: appInfo.name, url: appInfo.url },
  });
}

export const createWebhookCrypto = (): Stripe.CryptoProvider => Stripe.createSubtleCryptoProvider();
