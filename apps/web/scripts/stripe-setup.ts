// Creates what the pricing page sells in a Stripe account, from the site's settings
// (`name` and `billing` in arcadia.config.ts): two Products (the paid tier, with a monthly and a
// yearly Price; the lifetime plan, with a one-time Price), each Price under the lookup key the
// site asks for. Only plans on sale get a Price; a plan taken off sale keeps its old Price, so
// members already on it keep paying it. Safe to run again: anything that matches is left alone.
//
// Product IDs are `<lookupKeyPrefix>` and `<lookupKeyPrefix>_lifetime` (StripeCatalog), so a
// second run finds them instead of making copies.
//
// The key comes from STRIPE_SETUP_KEY, else STRIPE_RESTRICTED_KEY in apps/web/.dev.vars. It
// needs Products and Prices write access. Live keys are refused unless --live is given.
//
//   npm run stripe:setup -w @arcadia/web
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PlanOffer } from '@arcadia/domain';
import {
  StripeCatalog,
  StripePriceSync,
  createStripeClient,
  type StripeProduct,
} from '@arcadia/infrastructure/stripe';
import { SITE } from '../lib/site';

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
const stripe = createStripeClient(apiKey, { name: SITE.name, url: SITE.origin });
const catalog = new StripeCatalog({ siteName: SITE.name, billing: SITE.billing });

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : value?.id;

async function ensureProduct(product: StripeProduct): Promise<void> {
  let existing:
    | { name: string; description: string | null; tax_code?: string | { id: string } | null }
    | undefined;
  try {
    existing = await stripe.products.retrieve(product.id);
  } catch {
    existing = undefined;
  }
  if (!existing) {
    await stripe.products.create({ ...product });
    console.log(`product ${product.id}: created`);
    return;
  }
  // Stripe Tax reads the product's tax code, and Checkout shows its name: keep both in line
  // with the site's settings.
  if (
    existing.name === product.name &&
    existing.description === product.description &&
    idOf(existing.tax_code) === product.tax_code
  ) {
    console.log(`product ${product.id}: exists`);
    return;
  }
  await stripe.products.update(product.id, {
    name: product.name,
    description: product.description,
    tax_code: product.tax_code,
  });
  console.log(`product ${product.id}: name, description and tax code set from the site settings`);
}

// Creates a missing price, keeps a matching one, and replaces one whose amount, interval,
// currency or tax behaviour changed: the lookup key moves to the new price and the old one is
// deactivated.
const priceSync = new StripePriceSync(stripe, catalog);

async function ensurePrice(offer: PlanOffer): Promise<void> {
  const product = catalog.productOf(offer.plan).id;
  console.log(`price ${offer.lookupKey}: ${await priceSync.sync(offer, product)}`);
}

for (const product of [catalog.pro, catalog.lifetime]) await ensureProduct(product);
for (const offer of catalog.offers()) await ensurePrice(offer);
if (catalog.offers().length === 0) {
  console.log('stripe-setup: no plan is on sale (billing in arcadia.config.ts); no prices made.');
}
console.log('stripe-setup: done. Next: save the Customer Portal settings in the Dashboard.');
