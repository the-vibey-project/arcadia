import { describe, expect, it } from 'vitest';
import { PLAN_OFFERS, type PlanOffer } from '@arcadia/domain';
import {
  StripePriceSync,
  type PriceCreate,
  type StripePriceLike,
  type StripePricesLike,
} from '../src/billing/stripe-price-sync';

/** Prices kept in memory; records every create and update, in order. */
class FakePrices implements StripePricesLike {
  readonly calls: string[] = [];
  readonly created: PriceCreate[] = [];
  private next = 1;

  constructor(private readonly byKey: Record<string, StripePriceLike> = {}) {}

  readonly prices = {
    list: async (params: { lookup_keys: string[]; limit: number }) => {
      const found = params.lookup_keys
        .map((key) => this.byKey[key])
        .filter((p): p is StripePriceLike => p !== undefined);
      return Promise.resolve({ data: found.slice(0, params.limit) });
    },
    create: async (params: PriceCreate) => {
      const id = `price_new_${String(this.next++)}`;
      this.calls.push(`create ${id}`);
      this.created.push(params);
      return Promise.resolve({ id });
    },
    update: async (id: string, params: { active: boolean }) => {
      this.calls.push(`update ${id} active=${String(params.active)}`);
      return Promise.resolve({});
    },
  };
}

const price = (offer: PlanOffer, over: Partial<StripePriceLike> = {}): StripePriceLike => ({
  id: 'price_old',
  unit_amount: offer.cents,
  currency: 'usd',
  active: true,
  recurring: offer.interval ? { interval: offer.interval } : null,
  tax_behavior: 'exclusive',
  ...over,
});

const monthly = PLAN_OFFERS.pro_monthly;
const lifetime = PLAN_OFFERS.founding_lifetime;

describe('StripePriceSync', () => {
  it('creates a price when none has the lookup key', async () => {
    const stripe = new FakePrices();
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('created');
    expect(stripe.created).toEqual([
      {
        product: 'learn_pro',
        currency: 'usd',
        unit_amount: 12000,
        lookup_key: 'learn_pro_monthly',
        recurring: { interval: 'month' },
        tax_behavior: 'exclusive',
      },
    ]);
  });

  it('replaces a price that does not add tax on top', async () => {
    const stripe = new FakePrices({
      learn_pro_monthly: price(monthly, { tax_behavior: 'unspecified' }),
    });
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('replaced');
    expect(stripe.created[0]).toMatchObject({
      tax_behavior: 'exclusive',
      transfer_lookup_key: true,
    });
  });

  it('keeps a price whose amount and interval match', async () => {
    const stripe = new FakePrices({ learn_pro_monthly: price(monthly) });
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('kept');
    expect(stripe.calls).toEqual([]);
  });

  it('replaces a price whose amount differs, creating before deactivating', async () => {
    const stripe = new FakePrices({ learn_pro_monthly: price(monthly, { unit_amount: 1200 }) });
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('replaced');
    expect(stripe.calls).toEqual(['create price_new_1', 'update price_old active=false']);
    expect(stripe.created[0]).toMatchObject({
      unit_amount: 12000,
      lookup_key: 'learn_pro_monthly',
      transfer_lookup_key: true,
    });
  });

  it('replaces a price whose interval differs', async () => {
    const stripe = new FakePrices({
      learn_pro_monthly: price(monthly, { recurring: { interval: 'year' } }),
    });
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('replaced');
  });

  it('replaces a price in another currency', async () => {
    const stripe = new FakePrices({ learn_pro_monthly: price(monthly, { currency: 'eur' }) });
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('replaced');
  });

  it('replaces an inactive price', async () => {
    const stripe = new FakePrices({ learn_pro_monthly: price(monthly, { active: false }) });
    expect(await new StripePriceSync(stripe).sync(monthly, 'learn_pro')).toBe('replaced');
    expect(stripe.calls).toEqual(['create price_new_1', 'update price_old active=false']);
  });

  it('creates a one-time price without `recurring`', async () => {
    const stripe = new FakePrices();
    await new StripePriceSync(stripe).sync(lifetime, 'learn_founding_member');
    expect(stripe.created[0]).toEqual({
      product: 'learn_founding_member',
      currency: 'usd',
      unit_amount: 480000,
      lookup_key: 'learn_founding_lifetime',
      tax_behavior: 'exclusive',
    });
  });

  it('keeps a one-time price that matches', async () => {
    const stripe = new FakePrices({ learn_founding_lifetime: price(lifetime) });
    expect(await new StripePriceSync(stripe).sync(lifetime, 'learn_founding_member')).toBe('kept');
    expect(stripe.calls).toEqual([]);
  });

  it('replaces a one-time price that became recurring', async () => {
    const stripe = new FakePrices({
      learn_founding_lifetime: price(lifetime, { recurring: { interval: 'month' } }),
    });
    expect(await new StripePriceSync(stripe).sync(lifetime, 'learn_founding_member')).toBe(
      'replaced',
    );
  });
});
