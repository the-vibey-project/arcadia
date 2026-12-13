-- Billing (M4). Stripe holds the money and the subscriptions; these tables hold what this site
-- needs to act on them: which Stripe customer each learner is, the access their payments add
-- up to (rebuilt from Stripe on every webhook), Founding Member passes, and the webhook events
-- already processed. Written by D1BillingStore; deleting a user deletes all of it.

-- One Stripe customer per learner, created at their first checkout.
create table "billing_customer" (
  "userId" text not null primary key references "user" ("id") on delete cascade,
  "stripeCustomerId" text not null unique,
  "createdAt" text not null
);

-- What lessons open: read on every premium request, so one indexed row per learner.
-- "activeThrough" is the last day paid for (YYYY-MM-DD); null for free and lifetime plans.
create table "entitlement" (
  "userId" text not null primary key references "user" ("id") on delete cascade,
  "plan" text not null check ("plan" in ('free', 'pro_monthly', 'pro_annual', 'founding_lifetime')),
  "activeThrough" text,
  "updatedAt" text not null
);

-- One row per Founding Member payment (a Stripe PaymentIntent). A full refund sets
-- "refundedAt"; the pass counts toward the 100 seats only while that is null.
create table "founding_pass" (
  "paymentId" text not null primary key,
  "userId" text not null references "user" ("id") on delete cascade,
  "purchasedAt" text not null,
  "refundedAt" text
);
create index "founding_pass_user" on "founding_pass" ("userId");

-- Stripe event IDs already processed, so a redelivered webhook changes nothing.
create table "stripe_event" (
  "id" text not null primary key,
  "type" text not null,
  "receivedAt" text not null
) without rowid;
