import type Stripe from 'stripe';
import { describe, expect, it } from 'vitest';
import { instant, isoDate, planOffer, resolveSiteConfig } from '@arcadia/domain';
import type { CheckoutRequest } from '@arcadia/application';
import { D1BillingStore, R2PremiumLessons } from '../src/edge';
import {
  createStripeClient,
  createWebhookCrypto,
  StripeCatalog,
  StripeEventReader,
  StripeGateway,
  WEBHOOK_EVENTS,
  type StripeBillingLike,
  type StripeEventsLike,
} from '../src/stripe';
import { SqliteD1 } from './sqlite-d1';

/** The default plans with the lifetime one on sale: products arcadia_pro, arcadia_pro_lifetime. */
const BILLING = resolveSiteConfig({ billing: { lifetime: { enabled: true } } }).billing;
const catalog = new StripeCatalog({ siteName: 'Arcadia', billing: BILLING });

const at = instant('2026-12-10T12:00:00.000Z');
const later = instant('2026-12-11T12:00:00.000Z');

describe('D1BillingStore', () => {
  it('links a learner to one Stripe customer, first link winning', async () => {
    const store = new D1BillingStore(new SqliteD1());
    expect(await store.customerOf('u1')).toBeNull();
    expect(await store.userOf('cus_1')).toBeNull();
    await store.linkCustomer('u1', 'cus_1', at);
    await store.linkCustomer('u1', 'cus_2', at);
    expect(await store.customerOf('u1')).toBe('cus_1');
    expect(await store.userOf('cus_1')).toBe('u1');
    expect(await store.userOf('cus_2')).toBeNull();
  });

  it('keeps one entitlement row per learner, rewritten on every sync', async () => {
    const store = new D1BillingStore(new SqliteD1());
    expect(await store.entitlement('u1')).toBeNull();
    await store.setEntitlement(
      'u1',
      { plan: 'pro_monthly', activeThrough: isoDate('2027-01-01') },
      at,
    );
    expect(await store.entitlement('u1')).toEqual({
      plan: 'pro_monthly',
      activeThrough: isoDate('2027-01-01'),
    });
    await store.setEntitlement('u1', { plan: 'free', activeThrough: null }, later);
    expect(await store.entitlement('u1')).toEqual({ plan: 'free', activeThrough: null });
  });

  it('counts lifetime purchases once per payment, and not once refunded', async () => {
    const store = new D1BillingStore(new SqliteD1());
    expect(await store.hasLifetime('u1')).toBe(false);
    await store.grantLifetime('u1', 'pi_1', at);
    await store.grantLifetime('u1', 'pi_1', later);
    expect(await store.lifetimeSold()).toBe(1);
    expect(await store.hasLifetime('u1')).toBe(true);
    await store.revokeLifetime('pi_1', later);
    await store.revokeLifetime('pi_1', at);
    expect(await store.lifetimeSold()).toBe(0);
    expect(await store.hasLifetime('u1')).toBe(false);
  });

  it('remembers processed events', async () => {
    const store = new D1BillingStore(new SqliteD1());
    expect(await store.seen('evt_1')).toBe(false);
    await store.remember('evt_1', 'invoice.paid', at);
    await store.remember('evt_1', 'invoice.paid', later);
    expect(await store.seen('evt_1')).toBe(true);
  });
});

describe('R2PremiumLessons', () => {
  it('opens a lesson under its key and reports a missing one', async () => {
    const body = new ReadableStream();
    const bucket = {
      get: (key: string) =>
        Promise.resolve(key === 'lessons/b/c/l.json' ? { body, size: 12, httpEtag: '"e"' } : null),
    };
    const lessons = new R2PremiumLessons(bucket);
    expect(await lessons.open('b/c/l')).toEqual({ body, size: 12, etag: '"e"' });
    expect(await lessons.open('b/c/x')).toBeNull();
  });
});

/** A Stripe subscription with one item, at API version 2025-03-31 or later. */
function subscription(
  lookupKey: string | null,
  over: Partial<Stripe.Subscription> = {},
  price: Record<string, unknown> = {},
): Stripe.Subscription {
  return {
    id: 'sub_1',
    status: 'active',
    cancel_at_period_end: false,
    items: {
      data: [
        {
          price: { lookup_key: lookupKey, ...price },
          current_period_start: Date.parse('2026-12-01T09:00:00Z') / 1000,
          current_period_end: Date.parse('2027-01-01T09:00:00Z') / 1000,
        },
      ],
    },
    ...over,
  } as unknown as Stripe.Subscription;
}

class FakeStripe implements StripeBillingLike {
  calls: { method: string; params: unknown }[] = [];
  subs: Stripe.Subscription[] = [];
  priceIds: string[] = ['price_1'];
  sessionUrl: string | null = 'https://checkout.stripe.test/s';

  private log<T>(method: string, params: unknown, value: T): Promise<T> {
    this.calls.push({ method, params });
    return Promise.resolve(value);
  }

  customers = {
    create: (p: Stripe.CustomerCreateParams) => this.log('customers.create', p, { id: 'cus_1' }),
  };
  checkout = {
    sessions: {
      create: (p: Stripe.Checkout.SessionCreateParams) =>
        this.log('checkout.create', p, { url: this.sessionUrl }),
    },
  };
  billingPortal = {
    sessions: {
      create: (p: Stripe.BillingPortal.SessionCreateParams) =>
        this.log('portal.create', p, { url: 'https://billing.stripe.test/p' }),
    },
  };
  subscriptions = {
    list: (p: Stripe.SubscriptionListParams) =>
      this.log('subscriptions.list', p, { data: this.subs }),
    update: (id: string, p: Stripe.SubscriptionUpdateParams) =>
      this.log('subscriptions.update', { id, ...p }, {}),
  };
  prices = {
    list: (p: Stripe.PriceListParams) =>
      this.log('prices.list', p, { data: this.priceIds.map((id) => ({ id })) }),
  };
}

const request = (over: Partial<CheckoutRequest>): CheckoutRequest => ({
  customerId: 'cus_1',
  userId: 'u1',
  offer: planOffer(BILLING, 'pro_monthly'),
  trialDays: 7,
  successUrl: 'https://site.test/account?checkout=success',
  cancelUrl: 'https://site.test/pricing?checkout=cancelled',
  ...over,
});

describe('StripeGateway', () => {
  it('creates a customer with the learner’s email, and their name when they have one', async () => {
    const stripe = new FakeStripe();
    const gateway = new StripeGateway(stripe, catalog);
    expect(await gateway.createCustomer({ id: 'u1', email: 'a@example.test', name: 'A' })).toBe(
      'cus_1',
    );
    await gateway.createCustomer({ id: 'u2', email: 'b@example.test', name: '' });
    expect(stripe.calls.map((c) => c.params)).toEqual([
      { email: 'a@example.test', name: 'A', metadata: { userId: 'u1' } },
      { email: 'b@example.test', metadata: { userId: 'u2' } },
    ]);
  });

  it('opens a subscription Checkout with the trial, finding the price once by lookup key', async () => {
    const stripe = new FakeStripe();
    const gateway = new StripeGateway(stripe, catalog);
    expect(await gateway.checkoutUrl(request({}))).toBe('https://checkout.stripe.test/s');
    await gateway.checkoutUrl(request({ trialDays: 0 }));
    const lookups = stripe.calls.filter((c) => c.method === 'prices.list');
    expect(lookups).toEqual([
      {
        method: 'prices.list',
        params: { lookup_keys: ['arcadia_pro_monthly'], active: true, limit: 1 },
      },
    ]);
    const sessions = stripe.calls
      .filter((c) => c.method === 'checkout.create')
      .map((c) => c.params);
    expect(sessions[0]).toEqual({
      customer: 'cus_1',
      client_reference_id: 'u1',
      line_items: [{ price: 'price_1', quantity: 1 }],
      success_url: 'https://site.test/account?checkout=success',
      cancel_url: 'https://site.test/pricing?checkout=cancelled',
      integration_identifier: 'arcadia-checkout',
      mode: 'subscription',
      subscription_data: { trial_period_days: 7 },
    });
    expect(sessions[1]).not.toHaveProperty('subscription_data');
    expect(JSON.stringify(sessions)).not.toContain('payment_method_types');
  });

  it('turns on Stripe Tax and collects a billing address only when told to', async () => {
    const stripe = new FakeStripe();
    await new StripeGateway(stripe, catalog, { automaticTax: true }).checkoutUrl(request({}));
    expect(stripe.calls.at(-1)?.params).toMatchObject({
      automatic_tax: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { address: 'auto' },
    });
    const off = new FakeStripe();
    await new StripeGateway(off, catalog, { automaticTax: false }).checkoutUrl(request({}));
    expect(off.calls.at(-1)?.params).not.toHaveProperty('automatic_tax');
    expect(off.calls.at(-1)?.params).not.toHaveProperty('billing_address_collection');
  });

  it('sells the lifetime plan as a one-time payment', async () => {
    const stripe = new FakeStripe();
    await new StripeGateway(stripe, catalog).checkoutUrl(
      request({ offer: planOffer(BILLING, 'lifetime'), trialDays: 0 }),
    );
    expect(stripe.calls.at(-1)?.params).toMatchObject({ mode: 'payment' });
  });

  it('fails loudly when the price is missing or Stripe returns no URL', async () => {
    const missing = new FakeStripe();
    missing.priceIds = [];
    await expect(new StripeGateway(missing, catalog).checkoutUrl(request({}))).rejects.toThrow(
      'no active Stripe price has the lookup key arcadia_pro_monthly',
    );
    const noUrl = new FakeStripe();
    noUrl.sessionUrl = null;
    await expect(new StripeGateway(noUrl, catalog).checkoutUrl(request({}))).rejects.toThrow(
      'without a URL',
    );
  });

  it('opens the Customer Portal for the customer', async () => {
    const stripe = new FakeStripe();
    expect(
      await new StripeGateway(stripe, catalog).portalUrl('cus_1', 'https://site.test/account'),
    ).toBe('https://billing.stripe.test/p');
    expect(stripe.calls[0]?.params).toEqual({
      customer: 'cus_1',
      return_url: 'https://site.test/account',
    });
  });

  it('reads this site’s subscriptions with their item-level periods', async () => {
    const stripe = new FakeStripe();
    stripe.subs = [
      subscription('arcadia_pro_annual', { status: 'trialing', cancel_at_period_end: true }),
      subscription('someone_elses_price'),
      subscription(null),
    ];
    expect(await new StripeGateway(stripe, catalog).subscriptions('cus_1')).toEqual([
      {
        id: 'sub_1',
        plan: 'pro_annual',
        status: 'trialing',
        periodStart: isoDate('2026-12-01'),
        periodEnd: isoDate('2027-01-01'),
        cancelAtPeriodEnd: true,
      },
    ]);
    expect(stripe.calls[0]?.params).toEqual({ customer: 'cus_1', status: 'all', limit: 100 });
  });

  it('ends a subscription with its period', async () => {
    const stripe = new FakeStripe();
    await new StripeGateway(stripe, catalog).endAtPeriodEnd('sub_9');
    expect(stripe.calls[0]?.params).toEqual({ id: 'sub_9', cancel_at_period_end: true });
  });
});

function event(type: string, object: Record<string, unknown>): Stripe.Event {
  return { id: `evt_${type}`, type, data: { object } } as unknown as Stripe.Event;
}

function events(
  overrides: {
    charge?: string | null;
    lines?: (string | Record<string, unknown> | null)[];
    verified?: Stripe.Event;
  } = {},
) {
  const retrieved: string[] = [];
  const stripe: StripeEventsLike = {
    webhooks: {
      constructEventAsync: (payload, header, secret, tolerance, provider) => {
        if (header !== 't=1,v1=good' || secret !== 'whsec_test') {
          return Promise.reject(new Error('No signatures found matching the expected signature'));
        }
        expect(tolerance).toBeUndefined();
        expect(provider).toBe(crypto);
        return Promise.resolve(overrides.verified ?? (JSON.parse(payload) as Stripe.Event));
      },
    },
    charges: {
      retrieve: (id) => {
        retrieved.push(id);
        return Promise.resolve({
          customer: overrides.charge === undefined ? 'cus_1' : overrides.charge,
        });
      },
    },
    checkout: {
      sessions: {
        listLineItems: () =>
          Promise.resolve({
            data: (overrides.lines ?? ['arcadia_pro_lifetime']).map((k) =>
              k === null
                ? { price: null }
                : typeof k === 'string'
                  ? { price: { lookup_key: k } }
                  : { price: k },
            ),
          }),
      },
    },
  };
  const crypto = createWebhookCrypto();
  return { reader: new StripeEventReader(stripe, catalog, 'whsec_test', crypto), retrieved };
}

describe('StripeEventReader', () => {
  it('verifies the signature over the raw body before reading anything', async () => {
    const { reader } = events();
    const body = JSON.stringify(event('invoice.paid', { customer: 'cus_1' }));
    expect(await reader.read(body, 't=1,v1=good')).toEqual({
      kind: 'customer_changed',
      id: 'evt_invoice.paid',
      type: 'invoice.paid',
      customerId: 'cus_1',
    });
    await expect(reader.read(body, 't=1,v1=forged')).rejects.toThrow('No signatures found');
  });

  it('treats subscription and invoice events as "re-read this customer"', async () => {
    const { reader } = events();
    for (const type of [
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'invoice.payment_failed',
      'checkout.session.async_payment_failed',
    ]) {
      expect(await reader.normalize(event(type, { customer: { id: 'cus_7' } }))).toMatchObject({
        kind: 'customer_changed',
        customerId: 'cus_7',
      });
    }
    expect(await reader.normalize(event('invoice.paid', { customer: null }))).toMatchObject({
      kind: 'ignored',
    });
  });

  it('re-reads the customer after a subscription Checkout', async () => {
    const { reader } = events();
    const done = event('checkout.session.completed', { customer: 'cus_1', mode: 'subscription' });
    expect(await reader.normalize(done)).toMatchObject({ kind: 'customer_changed' });
    const guest = event('checkout.session.completed', { customer: null, mode: 'subscription' });
    expect(await reader.normalize(guest)).toMatchObject({ kind: 'ignored' });
  });

  it('grants the lifetime plan only once its payment is in, and only for that price', async () => {
    const paid = {
      id: 'cs_1',
      customer: 'cus_1',
      mode: 'payment',
      payment_status: 'paid',
      payment_intent: { id: 'pi_1' },
    };
    expect(await events().reader.normalize(event('checkout.session.completed', paid))).toEqual({
      kind: 'lifetime_paid',
      id: 'evt_checkout.session.completed',
      type: 'checkout.session.completed',
      customerId: 'cus_1',
      paymentId: 'pi_1',
    });
    const later = event('checkout.session.async_payment_succeeded', paid);
    expect(await events().reader.normalize(later)).toMatchObject({ kind: 'lifetime_paid' });
    const unpaid = event('checkout.session.completed', { ...paid, payment_status: 'unpaid' });
    expect(await events().reader.normalize(unpaid)).toMatchObject({ kind: 'ignored' });
    const noIntent = event('checkout.session.completed', { ...paid, payment_intent: null });
    expect(await events().reader.normalize(noIntent)).toMatchObject({ kind: 'ignored' });
    const other = events({ lines: ['another_product', null] }).reader;
    expect(await other.normalize(event('checkout.session.completed', paid))).toMatchObject({
      kind: 'ignored',
    });
  });

  it('reports refunds with their payment, and whether they were full', async () => {
    const { reader } = events();
    const full = event('charge.refunded', {
      customer: 'cus_1',
      payment_intent: 'pi_1',
      refunded: true,
    });
    expect(await reader.normalize(full)).toMatchObject({
      kind: 'payment_refunded',
      paymentId: 'pi_1',
      fully: true,
    });
    const loose = event('charge.refunded', {
      customer: 'cus_1',
      payment_intent: null,
      refunded: false,
    });
    expect(await reader.normalize(loose)).toMatchObject({ kind: 'customer_changed' });
    const anonymous = event('charge.refunded', {
      customer: null,
      payment_intent: 'pi_1',
      refunded: true,
    });
    expect(await reader.normalize(anonymous)).toMatchObject({ kind: 'ignored' });
  });

  it('follows disputes and fraud warnings through their charge to the customer', async () => {
    const { reader, retrieved } = events();
    expect(
      await reader.normalize(event('charge.dispute.created', { charge: 'ch_1' })),
    ).toMatchObject({
      kind: 'customer_changed',
      customerId: 'cus_1',
    });
    const warning = event('radar.early_fraud_warning.created', { charge: { id: 'ch_2' } });
    expect(await reader.normalize(warning)).toMatchObject({ kind: 'customer_changed' });
    expect(retrieved).toEqual(['ch_1', 'ch_2']);
    const lost = events({ charge: null }).reader;
    expect(await lost.normalize(event('charge.dispute.created', { charge: 'ch_3' }))).toMatchObject(
      {
        kind: 'ignored',
      },
    );
    expect(await reader.normalize(event('charge.dispute.created', { charge: null }))).toMatchObject(
      {
        kind: 'ignored',
      },
    );
  });

  it('ignores every event it was not built for', async () => {
    const { reader } = events();
    expect(await reader.normalize(event('product.created', {}))).toEqual({
      kind: 'ignored',
      id: 'evt_product.created',
      type: 'product.created',
    });
    expect(WEBHOOK_EVENTS).toContain('charge.dispute.created');
  });
});

describe('createStripeClient', () => {
  it('builds a fetch-based client and a SubtleCrypto webhook provider', () => {
    const client = createStripeClient('rk_test_example', {
      name: 'Arcadia',
      url: 'https://arcadia.example.com',
    });
    expect(typeof client.checkout.sessions.create).toBe('function');
    expect(typeof createWebhookCrypto().computeHMACSignatureAsync).toBe('function');
  });
});

describe('a price replaced by stripe:setup', () => {
  // transfer_lookup_key moves the lookup key to the new price: the old one, which existing
  // members keep paying, has none. The plan must still be read from its product and interval.
  const moved = (product: string, interval: 'month' | 'year' | null) => ({
    product,
    recurring: interval ? { interval } : null,
  });

  it("keeps a member's plan after their price loses its lookup key", async () => {
    const stripe = new FakeStripe();
    stripe.subs = [
      subscription(null, { id: 'sub_m' }, moved('arcadia_pro', 'month')),
      subscription(null, { id: 'sub_y' }, moved('arcadia_pro', 'year')),
      subscription(null, { id: 'sub_x' }, moved('prod_other', 'month')),
    ];
    const plans = (await new StripeGateway(stripe, catalog).subscriptions('cus_1')).map(
      (s) => s.plan,
    );
    expect(plans).toEqual(['pro_monthly', 'pro_annual']);
  });

  it('grants the lifetime plan bought on a replaced price', async () => {
    const paid = {
      id: 'cs_1',
      customer: 'cus_1',
      mode: 'payment',
      payment_status: 'paid',
      payment_intent: { id: 'pi_1' },
    };
    const { reader } = events({
      lines: [{ lookup_key: null, product: 'arcadia_pro_lifetime', recurring: null }],
    });
    expect(await reader.normalize(event('checkout.session.completed', paid))).toMatchObject({
      kind: 'lifetime_paid',
    });
  });
});
