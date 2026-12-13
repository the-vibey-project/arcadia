// Billing's composition root for the Worker: D1 for what each learner may open. Kept free of
// the Stripe SDK (see lib/stripe.ts), so the lesson and media routes that only read an
// entitlement stay small.
import { env } from 'cloudflare:workers';
import {
  AdmittedBillingStore,
  ComplimentaryBillingStore,
  PaidAccessGate,
  type BillingStoreInterface,
} from '@arcadia/application';
import { PaidAccessList, type Entitlement } from '@arcadia/domain';
import { D1AccountIdentities, D1BillingStore, SystemClock } from '@arcadia/infrastructure/edge';
import { currentUser } from './auth';

export const clock = new SystemClock();
export const billingStore = () => new D1BillingStore(env.DB);
const identities = () => new D1AccountIdentities(env.DB);

/**
 * Who may pay and open paid content. On the preview site only the accounts listed in
 * wrangler.jsonc's PAID_ACCESS_ALLOWLIST (an empty or missing list admits no one);
 * everywhere else, everyone.
 */
export function paidAccess(): PaidAccessGate {
  const list =
    env.SITE_ENV === 'preview'
      ? PaidAccessList.parse(env.PAID_ACCESS_ALLOWLIST ?? '')
      : PaidAccessList.open();
  return new PaidAccessGate(list, identities());
}

/** The billing store for paid-content reads: a learner paidAccess refuses has no entitlement. */
/**
 * The billing store with COMP_PRO_ACCOUNTS applied (production only: the owner's own
 * sign-ins get Pro and no bill). Without the var it is the plain store, with no extra read.
 */
export function entitledStore(): BillingStoreInterface {
  const comp = env.COMP_PRO_ACCOUNTS?.trim() ?? '';
  return comp === ''
    ? billingStore()
    : new ComplimentaryBillingStore(billingStore(), PaidAccessList.parse(comp), identities());
}

export const accessStore = () => new AdmittedBillingStore(entitledStore(), paidAccess());

/**
 * Refuses a form posted from another site. The request's own origin, not AUTH_URL:
 * `wrangler dev` rewrites both to the route's host.
 */
export const sameOrigin = (request: Request) =>
  request.headers.get('origin') === new URL(request.url).origin;

/** The signed-in learner's entitlement, or null for a guest or someone who never paid. */
export async function entitlementOf(request: Request): Promise<Entitlement | null> {
  const user = await currentUser(request);
  return user ? accessStore().entitlement(user.id) : null;
}

/** A 303 to a page of this site: what a form post answers with. */
export const seeOther = (request: Request, path: string) =>
  Response.redirect(new URL(path, request.url).toString(), 303);
