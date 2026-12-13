import { describe, expect, it } from 'vitest';
import { resolveSiteConfig, type SiteConfigInput } from '@arcadia/domain';
import { StripeCatalog } from '../src/stripe';

const billing = (over: NonNullable<SiteConfigInput['billing']> = {}) =>
  resolveSiteConfig({ billing: over }).billing;

describe('StripeCatalog', () => {
  const catalog = new StripeCatalog({
    siteName: 'Arcadia',
    billing: billing({ lifetime: { enabled: true } }),
  });

  it('names its products after the site, the tier and the lifetime plan', () => {
    expect(catalog.pro).toEqual({
      id: 'arcadia_pro',
      name: 'Arcadia Pro',
      description: 'Every lesson of every course on Arcadia, with slides, practice and narration.',
      tax_code: 'txcd_20060358',
    });
    expect(catalog.lifetime).toEqual({
      id: 'arcadia_pro_lifetime',
      name: 'Arcadia Lifetime',
      description: 'Pro for good, for the first 100 members.',
      tax_code: 'txcd_20060358',
    });
  });

  it('takes ids, names, currency and tax code from the operator’s settings', () => {
    const olympus = new StripeCatalog({
      siteName: 'Olympus Academy',
      billing: billing({
        tierName: 'Plus',
        currency: 'EUR',
        taxCode: 'txcd_10000000',
        lookupKeyPrefix: 'olympus',
        lifetime: { name: 'Patron', seats: null },
      }),
      taxBehavior: 'inclusive',
    });
    expect(olympus.pro).toMatchObject({ id: 'olympus', name: 'Olympus Academy Plus' });
    expect(olympus.lifetime).toEqual({
      id: 'olympus_lifetime',
      name: 'Olympus Academy Patron',
      description: 'Plus for good, with one payment.',
      tax_code: 'txcd_10000000',
    });
    expect(olympus.currency).toBe('eur');
    expect(olympus.taxBehavior).toBe('inclusive');
    expect(olympus.integrationId).toBe('olympus-academy-checkout');
    expect(catalog.taxBehavior).toBe('exclusive');
  });

  it('tags checkouts with a slug of the site name, or "site" when it has none', () => {
    expect(catalog.integrationId).toBe('arcadia-checkout');
    const symbols = new StripeCatalog({ siteName: '★ ★', billing: billing() });
    expect(symbols.integrationId).toBe('site-checkout');
  });

  it('prices only the plans on sale', () => {
    expect(catalog.offers().map((o) => o.plan)).toEqual(['pro_monthly', 'pro_annual', 'lifetime']);
    const lifetimeOnly = new StripeCatalog({
      siteName: 'Arcadia',
      billing: billing({
        monthly: { enabled: false },
        annual: { enabled: false },
        lifetime: { enabled: true },
      }),
    });
    expect(lifetimeOnly.offers().map((o) => o.plan)).toEqual(['lifetime']);
  });

  it('puts the subscriptions on the tier’s product and the lifetime plan on its own', () => {
    expect(catalog.productOf('pro_monthly').id).toBe('arcadia_pro');
    expect(catalog.productOf('pro_annual').id).toBe('arcadia_pro');
    expect(catalog.productOf('lifetime').id).toBe('arcadia_pro_lifetime');
  });

  it('reads a price’s plan by product and interval, then by lookup key', () => {
    expect(catalog.planOfPrice({ product: 'arcadia_pro', recurring: { interval: 'month' } })).toBe(
      'pro_monthly',
    );
    expect(
      catalog.planOfPrice({ product: { id: 'arcadia_pro' }, recurring: { interval: 'year' } }),
    ).toBe('pro_annual');
    expect(catalog.planOfPrice({ product: 'arcadia_pro_lifetime', recurring: null })).toBe(
      'lifetime',
    );
    expect(catalog.planOfPrice({ lookup_key: 'arcadia_pro_annual' })).toBe('pro_annual');
    expect(catalog.planOfPrice({ lookup_key: 'arcadia_pro_lifetime', product: null })).toBe(
      'lifetime',
    );
    expect(
      catalog.planOfPrice({ product: 'arcadia_pro', recurring: { interval: 'week' } }),
    ).toBeUndefined();
    expect(
      catalog.planOfPrice({ product: 'arcadia_pro_lifetime', recurring: { interval: 'month' } }),
    ).toBeUndefined();
    expect(catalog.planOfPrice({ lookup_key: 'someone_elses_price' })).toBeUndefined();
    expect(catalog.planOfPrice({ lookup_key: null })).toBeUndefined();
    expect(catalog.planOfPrice({})).toBeUndefined();
  });

  it('still recognises a plan the site has taken off sale', () => {
    const closed = new StripeCatalog({
      siteName: 'Arcadia',
      billing: billing({ monthly: { enabled: false } }),
    });
    expect(closed.offers().map((o) => o.plan)).toEqual(['pro_annual']);
    expect(closed.planOfPrice({ product: 'arcadia_pro', recurring: { interval: 'month' } })).toBe(
      'pro_monthly',
    );
    expect(closed.planOfPrice({ product: 'arcadia_pro_lifetime', recurring: null })).toBe(
      'lifetime',
    );
    expect(closed.planOfPrice({ lookup_key: 'arcadia_pro_monthly' })).toBe('pro_monthly');
  });
});
