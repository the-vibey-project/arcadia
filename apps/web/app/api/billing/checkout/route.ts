// The pricing page's buttons post here. Starts a Stripe Checkout for the plan and sends the
// learner to it (a complimentary account is told it already has the paid tier); a plan the
// site's settings leave off sale is refused. Nothing is granted here: access changes only when
// Stripe's webhook says the payment (or the trial) went through.
import { StartCheckout } from '@arcadia/application';
import { currentUser } from '../../../../lib/auth';
import { clock, entitledStore, paidAccess, sameOrigin, seeOther } from '../../../../lib/billing';
import { billingPolicy } from '../../../../lib/plans';
import { paymentsReady, stripeGateway } from '../../../../lib/stripe';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const plan = form?.get('plan');
  const user = await currentUser(request);
  if (!user) return seeOther(request, '/pricing?checkout=sign-in');
  if (!(await paidAccess().admits(user.id))) return seeOther(request, '/pricing?checkout=closed');
  if (!paymentsReady()) return seeOther(request, '/pricing?checkout=unavailable');

  // The plans on sale are the site's billing settings, the same ones the pricing page shows.
  const policy = billingPolicy();
  const result = await new StartCheckout(entitledStore(), stripeGateway(), clock, policy).run({
    user: { id: user.id, email: user.email, name: user.name },
    plan: typeof plan === 'string' ? plan : '',
    origin: new URL(request.url).origin,
  });
  switch (result.status) {
    case 'redirect':
      return Response.redirect(result.url, 303);
    case 'already':
      return seeOther(request, '/account?checkout=already');
    case 'sold_out':
      return seeOther(request, '/pricing?checkout=sold-out');
    default:
      return seeOther(request, '/pricing?checkout=unknown');
  }
}
