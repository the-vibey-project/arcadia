// "Manage billing" posts here: Stripe's Customer Portal, where a member changes plan, updates
// their card, sees invoices or cancels (at the end of the paid period).
import { OpenBillingPortal } from '@arcadia/application';
import { currentUser } from '../../../../lib/auth';
import { billingStore, paidAccess, sameOrigin, seeOther } from '../../../../lib/billing';
import { paymentsReady, stripeGateway } from '../../../../lib/stripe';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const user = await currentUser(request);
  if (!user) return seeOther(request, '/account');
  if (!(await paidAccess().admits(user.id))) return seeOther(request, '/account?checkout=closed');
  if (!paymentsReady()) return seeOther(request, '/account?checkout=unavailable');
  const returnUrl = new URL('/account', request.url).toString();
  const url = await new OpenBillingPortal(billingStore(), stripeGateway()).run(user.id, returnUrl);
  return url ? Response.redirect(url, 303) : seeOther(request, '/pricing');
}
