---
id: getting-started/optional-services/taking-payments
title: "Taking payments"
chapter: "Optional services"
words: 313
minutes: 2
---

# Taking payments

Arcadia can sell a paid tier through Stripe: a monthly plan, a yearly plan and a lifetime pass,
each of which you can switch off in `arcadia.config.ts`, along with its price, its currency and
its free trial. The command `npm run stripe:setup -w @arcadia/web` creates the products and
prices in your Stripe account to match.

A learner's access changes in exactly one place: the webhook Stripe calls after a payment, a
renewal or a cancellation. The webhook reads the customer back from Stripe and rewrites what
the learner may open, so the page a learner lands on after checkout never grants anything by
itself. Without a Stripe key, the pricing page simply says payments are not open yet.

## Email

Sign-in links, the contact form and a daily reminder all send email through Brevo, whose free
plan allows 300 emails a day. Arcadia rations that budget between the three kinds, so a busy
day of reminders can never stop learners from signing in. Change `email.dailyBudget` if your
plan allows more.

Daily reminders go out in each learner's own morning, and only when they have cards due or a
streak to keep. Every reminder carries a one-click unsubscribe link. Without an email key,
links and messages are printed in the server's log, which is how local development works.

## Audio and podcasts

A lesson can have narration. If you have an audiobook of your course, the importer can match
its tracks to the chapters and cut each lesson's stretch. Otherwise `npm run arcadia -- audio`
can narrate lessons with Kokoro, a small text-to-speech model that runs on your own computer;
it currently needs a Mac with Apple silicon.

Narrated courses also become private podcast feeds for learners on the paid tier. Each learner
gets their own feed link, which stops working if they leave the paid tier or reset it from
their account page.
