// Prices are before sales tax, which Stripe Tax adds at checkout where it applies. The terms, the pricing page and the privacy page say so, and nothing says prices
// include tax.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('the tax wording', () => {
  it('says in the terms that sales tax is added at checkout', () => {
    const terms = source('app/terms/page.tsx');
    expect(terms).toContain(
      'in {currencyName()}, before sales tax. Where sales tax applies, Stripe works it out from your billing address and adds it at checkout, so you see the total before you pay.',
    );
    expect(terms).not.toContain('include tax');
  });

  it('says on the pricing page that prices are plus sales tax', () => {
    expect(source('app/pricing/page.tsx')).toContain(
      'Prices are in {currencyName()}, plus sales tax where it applies.',
    );
  });

  it('says on the privacy page why Stripe asks for a billing address', () => {
    expect(source('app/privacy/page.tsx')).toContain(
      'To work out sales tax, Stripe also asks for your billing address, which it keeps with your payment records; we do not keep it.',
    );
  });
});
