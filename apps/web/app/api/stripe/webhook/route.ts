// Stripe's webhook: the only place a payment changes what a learner may open. The signature
// is checked over the raw body first; then each event re-reads the customer from Stripe and
// rewrites their entitlement (see HandleBillingEvent). A failure answers 500, and Stripe
// retries the event later, for up to three days.
import { HandleBillingEvent, type BillingEvent } from '@arcadia/application';
import { env } from 'cloudflare:workers';
import { webhookBucket } from '@arcadia/platform';
import { billingStore, clock } from '../../../../lib/billing';
import { billingPolicy } from '../../../../lib/plans';
import { paymentsReady, stripeGateway, webhookReader } from '../../../../lib/stripe';

export const dynamic = 'force-dynamic';

// Per isolate, like the Python preset: 240 burst, refilling 4/s.
const bucket = webhookBucket('stripe-webhook');

/** Events the owner should look at in the Dashboard; access is re-read either way. */
const REVIEW = new Set(['charge.dispute.created', 'radar.early_fraud_warning.created']);

export async function POST(request: Request): Promise<Response> {
  // Empty 429 body: detail strings would leak the budget.
  if (!bucket.consume()) return new Response(null, { status: 429 });
  const signature = request.headers.get('stripe-signature');
  if (!signature || !env.STRIPE_WEBHOOK_SECRET || !paymentsReady()) {
    return new Response(null, { status: 400 });
  }

  let event: BillingEvent;
  try {
    event = await webhookReader().read(await request.text(), signature);
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const handle = new HandleBillingEvent(billingStore(), stripeGateway(), clock, billingPolicy());
    const outcome = await handle.run(event);
    if (REVIEW.has(event.type))
      console.warn(`stripe: ${event.type} ${event.id}: review it in the Dashboard`);
    return Response.json({ received: true, outcome });
  } catch (error) {
    console.error(`stripe: ${event.type} ${event.id} failed: ${String(error)}`);
    return new Response(null, { status: 500 });
  }
}
