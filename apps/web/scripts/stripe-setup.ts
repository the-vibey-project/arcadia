// Creates what the pricing page sells in a Stripe account: two Products (Pro, with a monthly
// and a yearly Price; Founding Member, with a one-time Price), each Price under the lookup key
// the site asks for. Safe to run again: anything that exists is left alone.
//
// The key comes from STRIPE_SETUP_KEY, else STRIPE_RESTRICTED_KEY in apps/web/.dev.vars. It
// needs Products and Prices write access. Live keys are refused unless --live is given.
//
//   npm run stripe:setup -w @arcadia/web
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAN_OFFERS, type PlanOffer } from '@arcadia/domain';
import {
  STRIPE_PRODUCTS,
  StripePriceSync,
  createStripeClient,
  productOf,
  type StripeProductId,
} from '@arcadia/infrastructure/stripe';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function key(): Promise<string> {
  if (process.env.STRIPE_SETUP_KEY) return process.env.STRIPE_SETUP_KEY;
  const vars = await readFile(join(web, '.dev.vars'), 'utf8').catch(() => '');
  const line = vars.split('\n').find((l) => l.startsWith('STRIPE_RESTRICTED_KEY='));
  return line?.slice('STRIPE_RESTRICTED_KEY='.length).trim() ?? '';
}

const apiKey = await key();
if (!/^(rk|sk)_(test|live)_/.test(apiKey)) {
  console.error(
    'stripe-setup: set STRIPE_RESTRICTED_KEY in apps/web/.dev.vars (or STRIPE_SETUP_KEY)',
  );
  process.exit(2);
}
if (apiKey.includes('_live_') && !process.argv.includes('--live')) {
  console.error('stripe-setup: that is a live key; pass --live to create live products');
  process.exit(2);
}
const stripe = createStripeClient(apiKey);

// Product IDs are fixed (STRIPE_PRODUCTS), so a second run finds them instead of making copies.

async function ensureProduct(id: StripeProductId): Promise<void> {
  let existing: { tax_code?: string | { id: string } | null } | undefined;
  try {
    existing = await stripe.products.retrieve(id);
  } catch {
    existing = undefined;
  }
  if (existing) {
    // Stripe Tax reads the product's tax code: give an older product the one STRIPE_PRODUCTS names.
    const code = typeof existing.tax_code === 'string' ? existing.tax_code : existing.tax_code?.id;
    if (code === STRIPE_PRODUCTS[id].tax_code) {
      console.log(`product ${id}: exists`);
    } else {
      await stripe.products.update(id, { tax_code: STRIPE_PRODUCTS[id].tax_code });
      console.log(`product ${id}: tax code set to ${STRIPE_PRODUCTS[id].tax_code}`);
    }
  } else {
    await stripe.products.create({ id, ...STRIPE_PRODUCTS[id] });
    console.log(`product ${id}: created`);
  }
}

// Creates a missing price, keeps a matching one, and replaces one whose amount or interval
// changed: the lookup key moves to the new price and the old one is deactivated.
const priceSync = new StripePriceSync(stripe);

async function ensurePrice(offer: PlanOffer): Promise<void> {
  console.log(`price ${offer.lookupKey}: ${await priceSync.sync(offer, productOf(offer))}`);
}

for (const id of Object.keys(STRIPE_PRODUCTS) as StripeProductId[]) await ensureProduct(id);
for (const offer of Object.values(PLAN_OFFERS)) await ensurePrice(offer);
console.log('stripe-setup: done. Next: save the Customer Portal settings in the Dashboard.');
