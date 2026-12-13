// The one place a Stripe client is built. On Workers it must use fetch and SubtleCrypto: the
// SDK's Node defaults (node:http, synchronous HMAC) do not exist there.
import Stripe from 'stripe';

export function createStripeClient(apiKey: string): Stripe {
  return new Stripe(apiKey, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
    appInfo: { name: 'arcadia', url: 'https://arcadia.example.com' },
  });
}

export const createWebhookCrypto = (): Stripe.CryptoProvider => Stripe.createSubtleCryptoProvider();
