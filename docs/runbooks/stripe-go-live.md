# Stripe go-live

Turning on real payments on your production site (here `courses.example.org`). Until this is
done, production has no live key and the billing routes say payments are not open; everything
else works. What is on sale, at what price and in which currency is `billing` in
`arcadia.config.ts`. Do every step in the Stripe Dashboard's **live mode** unless it says
sandbox. Why access works this way is in ADR 0004.

## Before you start

- The terms, privacy and refund pages are final (a lawyer has read them). They take the seller,
  governing law, minimum age and refund window from `legal` in `arcadia.config.ts`.
- The tax decision is made (see "Stripe Tax" below).
- The paid path has been tested on preview with the sandbox: checkout, the webhook granting the
  paid tier, the Customer Portal, cancelling, and a refund.

## 1. A restricted key for the Worker

Developers → API keys → Create restricted key, named for the site. Give it only:

| Resource          | Access |
| ----------------- | ------ |
| Checkout Sessions | Write  |
| Customer portal   | Write  |
| Customers         | Write  |
| Subscriptions     | Write  |
| Prices            | Read   |
| Charges           | Read   |

Then, in `apps/web`:

```bash
npx wrangler secret put STRIPE_RESTRICTED_KEY      # the rk_live_ key
```

## 2. Products and prices

`npm run stripe:setup` creates the products and the prices the site finds by lookup key
(`<prefix>_monthly`, `<prefix>_annual`, `<prefix>_lifetime`, from `billing` in
`arcadia.config.ts`), for the plans on sale, in `billing.currency`, tax code and tax behaviour
included. It needs Products and Prices write access, so use a separate key you delete afterwards:

```bash
npm run stripe:setup -w @arcadia/web -- --live   # with STRIPE_SETUP_KEY exported
```

Typing a key on the command line puts it in shell history; instead run
`read -s STRIPE_SETUP_KEY && export STRIPE_SETUP_KEY`, paste the key, and leave the variable off
the command. Delete the setup key in Stripe when done.

## 3. The webhook

Developers → Webhooks → Add endpoint:

- URL: `https://courses.example.org/api/stripe/webhook`
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`, `customer.subscription.created`,
  `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
  `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`,
  `radar.early_fraud_warning.created`

Then put its signing secret:

```bash
npx wrangler secret put STRIPE_WEBHOOK_SECRET      # whsec_…
```

## 4. The Customer Portal

Settings → Billing → Customer portal: allow cancelling and switching plans, and set the
plan-switching list to the monthly and annual prices `stripe:setup` made. The list holds price
ids, so whenever `stripe:setup` replaces a price, update this list too.

## 5. Stripe Tax

Prices are before tax and both products carry `billing.taxCode` (by default `txcd_20060358`,
written online courses). To collect tax:

1. Settings → Tax: set the head office address.
2. Add a registration for every place you must collect (your tax advisor decides which). Wait
   until each shows as **Collecting**.
3. Set `"STRIPE_TAX": "on"` in the production `vars` of `apps/web/wrangler.jsonc` and release.

Never turn it on before step 2: with no registration, Stripe collects nothing while the site
says tax is added. `wrangler.jsonc` ships with `"STRIPE_TAX": ""` in both environments, which
keeps Stripe Tax off; any value other than `on` does.

## 6. Check it

1. Release (see [releasing](releasing.md)); the smoke test must pass.
2. Buy the monthly plan with your own card. Within seconds, `/account` shows the paid tier:
   that came from the webhook, not the success page.
3. Developers → Webhooks → the endpoint: every event shows 200.
4. Open the Customer Portal from `/account`, cancel, and check access lasts until the period ends.
5. Refund the payment in Stripe. A refund alone does not end a subscription: cancel it in Stripe
   too (cancel immediately), then check `/account` no longer shows the paid tier. A full refund of a
   lifetime plan ends that plan by itself.

## Optional: the lifetime plan

Off until `billing.lifetime.enabled` is `true` in `arcadia.config.ts`; then rerun
`npm run stripe:setup` and release. With `seats` set, seats sold are counted from
`lifetime_purchase`; with `seats: null` it never sells out.
