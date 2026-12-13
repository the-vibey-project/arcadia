# ADR 0004: Stripe access changes only in the webhook

- **Status:** Accepted. **Date:** 2026-12-10

## Context

The paid tier (`billing.tierName` in `arcadia.config.ts`, "Pro" by default) is sold through
Stripe: monthly and annual subscriptions, and a lifetime plan paid once (with an optional seat
limit), each switched on or off in the site's `billing` settings. A learner may close the tab
before the success page loads, and Stripe can deliver webhooks late, twice or out of order.
Access must still end up right, and no request may grant more than was paid for.

## Decision

- **Three Stripe surfaces:** Checkout for buying, the Customer Portal for cancelling and
  changing plans, and one webhook, `/api/stripe/webhook`.
- **Only the webhook changes access.** It checks the signature over the raw body first
  (`constructEventAsync`, since SubtleCrypto is async-only on Workers). Then
  `HandleBillingEvent` (`packages/application/src/billing.ts`) re-reads the customer from
  Stripe on every event and rewrites that learner's row in D1's `entitlement`. Processed event
  IDs go in `stripe_event`, so a repeated event does nothing. Subscriptions are not mirrored in
  D1.
- **Nothing is granted on the success page.** Checkout returns to `/account?checkout=success`,
  which grants nothing.
- **`BillingPolicy`** (`packages/domain/src/billing/billing-policy.ts`) decides what a payment
  is worth: access runs through the last day paid for, a cancellation takes effect at the
  period's end, and whether a purchase may start (no plan the site has off sale, and no lifetime
  plan past its seat limit, if it has one; `lifetime_purchase` counts the seats sold).
- **Prices are found by lookup key** (`<prefix>_monthly`, `<prefix>_annual`,
  `<prefix>_lifetime`, from `billing.lookupKeyPrefix` through `planOffers`), not by price ID.
  `npm run stripe:setup -w @arcadia/web` creates the products and prices for the plans on sale,
  with the site's currency and tax code (`billing.currency`, `billing.taxCode`).
- **A restricted key.** `STRIPE_RESTRICTED_KEY` is an `rk_` key; the webhook secret is
  `STRIPE_WEBHOOK_SECRET`. Without the key, the billing routes say payments are not open
  (`paymentsReady()` in `apps/web/lib/stripe.ts`), so a site can run free with no Stripe account.
- **The Stripe SDK stays out of other routes.** It lives behind the separate
  `@arcadia/infrastructure/stripe` entry, and only the billing routes import it.

## Consequences

- A missed, repeated or out-of-order event cannot leave access wrong for longer than the next
  event, because each one rebuilds the entitlement from Stripe.
- The webhook answers 500 on a failure, and Stripe retries the event for up to three days. It
  is rate-limited per isolate with the `@arcadia/platform` `webhookBucket` (240 burst, 4 a
  second). Disputes and early fraud warnings are logged for review in the Dashboard.
- Gated routes read `entitlement` and never call Stripe.
- Two reads layer on top without touching Stripe:
  - preview admits only the accounts in `PAID_ACCESS_ALLOWLIST` (`PaidAccessList`);
  - production's `COMP_PRO_ACCOUNTS` gives the operator's own sign-ins lifetime access with no
    Stripe row (`ComplimentaryBillingStore`, applied to the entitlement read only).
- Changing a price means a new price under the same lookup key; the code does not change.
- Stripe Tax (2026-12-13) follows the same shape: prices are before tax, and Checkout turns on
  `automatic_tax` only when the `STRIPE_TAX` var is `on`.
