# Route reference

Every API route, who may call it, and how its answer is cached. `test/docs-reference.test.ts`
fails when a route under `apps/web/app/api` is missing here.

Rules that hold for all of them:

- **A write must come from the site.** Every POST that changes something checks that `Origin`
  is the site's own and answers 403 otherwise (`sameOrigin` in `lib/billing.ts`). The Stripe
  webhook, which Stripe calls, and the one-click unsubscribe are the exceptions, each guarded by
  a signature instead.
- **Nothing private is cached.** Answers about a learner say `private, no-store`.
- **Every response** leaves with the headers in `lib/security-headers.ts`, and off production
  with `x-robots-tag: noindex`.
- "Pro" means the paid tier, whatever `billing.tierName` calls it: an entitlement read from D1
  (`lib/billing.ts`). On preview, only the accounts in `PAID_ACCESS_ALLOWLIST` have one.
- "Private files" are the answer keys, banks, quizzes and paid lesson bodies: bundled into the
  Worker by default, or in the R2 bucket with `storage.privateFiles: 'r2'` (ADR 0005).

## Pages

Every page is prerendered and served from the static cache, except `/verify/<id>`, which reads
one certificate from D1 on each request. A request for an address the site does not serve is
answered by the Worker with the prerendered 404 (`lib/missing-page.ts`), without rendering it.

## Sign-in and account

| Route                      | Methods   | Who       | Cache                 | What it does                                                                                     |
| -------------------------- | --------- | --------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| `/api/auth/<all>`          | GET, POST | anyone    | Better Auth's own     | Better Auth: OAuth, passkeys, magic links, sessions. Rate-limited; sign-in links rationed in D1. |
| `/api/account/methods`     | GET       | anyone    | `public, max-age=300` | Which sign-in methods are offered, from the secrets that are set.                                |
| `/api/account/plan`        | GET       | signed in | `private, no-store`   | The learner's plan and entitlement.                                                              |
| `/api/account/daily-email` | GET, POST | signed in | `private, no-store`   | Reads and sets the daily email switch.                                                           |
| `/api/learner`             | POST      | signed in | `private, no-store`   | Saves the browser's time zone, which places XP on the learner's local day.                       |

## Learning

| Route                                    | Methods   | Who                                 | Cache               | What it does                                                                                                                             |
| ---------------------------------------- | --------- | ----------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/lessons/<book>/<chapter>/<lesson>` | GET       | Pro                                 | `private, no-store` | A premium lesson's body, from the private files. The page itself is prerendered locked.                                                  |
| `/api/media/<book>/<chapter>/<lesson>`   | GET       | anyone for a free chapter, else Pro | not cached          | A lesson's narration: a redirect to a ten-minute R2 link (the object itself without the R2 signing keys). `r2` mode only; otherwise 404. |
| `/api/progress`                          | GET, POST | signed in                           | `private, no-store` | Finished lessons. A guest's local record merges into the account that signs in.                                                          |
| `/api/practice/check`                    | POST      | anyone; Pro for a premium lesson    | `private, no-store` | Grades one practice check against the private answer key. A first-attempt correct answer earns XP.                                       |
| `/api/review`                            | GET, POST | signed in                           | `private, no-store` | The daily review: up to 20 due cards and 5 new ones, scheduled by FSRS; POST rates a card.                                               |
| `/api/habit`                             | GET       | signed in                           | `private, no-store` | XP, level, streak and freezes, worked out from `activity_day` on every read.                                                             |
| `/api/achievements`                      | GET       | signed in                           | not cached          | The twelve achievements, derived on every read.                                                                                          |

## Assessment and certificates

| Route                     | Methods   | Who       | Cache      | What it does                                                                                                         |
| ------------------------- | --------- | --------- | ---------- | -------------------------------------------------------------------------------------------------------------------- |
| `/api/assignments/<id>`   | GET, POST | Pro       | not cached | A quiz: GET serves a signed set without answers; POST scores it at once. One scored attempt per rolling 24 hours.    |
| `/api/challenge`          | GET, POST | signed in | not cached | The weekly challenge: questions and a signed token, then the score. Free learners' questions come from free lessons. |
| `/api/assessment/<book>`  | GET, POST | Pro       | not cached | The final assessment, once unlocked. One attempt a day; the result shows counts, never answers.                      |
| `/api/grade/<book>`       | GET       | Pro       | not cached | The course grade and the learner's certificate, if issued.                                                           |
| `/api/certificate/<book>` | POST      | Pro       | not cached | Claims the certificate with the name to print, once the grade passes. One per learner and book.                      |
| `/api/verify/<id>`        | GET       | anyone    | not cached | Checks a certificate: one D1 read.                                                                                   |

## Podcast

| Route                                            | Methods | Who               | Cache               | What it does                                                                                       |
| ------------------------------------------------ | ------- | ----------------- | ------------------- | -------------------------------------------------------------------------------------------------- |
| `/api/podcast`                                   | GET     | signed in, Pro    | `private, no-store` | The learner's private feed links, one per narrated course (narration needs `r2` mode).             |
| `/api/podcast/reset`                             | POST    | signed in         | not cached          | "Reset my podcast links": bumps `learner.podcastVersion`, so every old link stops working.         |
| `/api/podcast/<book>/<token>`                    | GET     | a valid link, Pro | `private, no-store` | A course's feed (`.xml`). Answers 304 to a matching `If-None-Match`, weak tags and lists included. |
| `/api/podcast/<book>/<token>/<chapter>/<lesson>` | GET     | a valid link, Pro | not cached          | An episode (`.m4a`): a redirect to a ten-minute R2 link.                                           |

## Payments

| Route                   | Methods | Who             | Cache      | What it does                                                                                                                                   |
| ----------------------- | ------- | --------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/billing/checkout` | POST    | signed in       | not cached | Starts Stripe Checkout for a plan. Refuses learners who already have the paid tier, and any plan the site's `billing` settings leave off sale. |
| `/api/billing/portal`   | POST    | signed in       | not cached | Opens the Stripe Customer Portal.                                                                                                              |
| `/api/stripe/webhook`   | POST    | Stripe (signed) | not cached | The only place access changes: re-reads the customer from Stripe and rewrites D1's `entitlement`.                                              |

## Site

| Route                    | Methods   | Who           | Cache               | What it does                                                                                                                                                     |
| ------------------------ | --------- | ------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/contact`           | GET, POST | anyone        | `private, no-store` | GET: whether the form is open, and the Turnstile site key. POST: one message, verified by Turnstile; at most its share of `email.dailyBudget` a day (40 at 300). |
| `/api/email/unsubscribe` | GET, POST | a signed link | not cached          | Turns off the daily email. POST is the one-click unsubscribe mail apps send (RFC 8058).                                                                          |
| `/api/health`            | GET       | anyone        | not cached          | One D1 read; the smoke test calls it.                                                                                                                            |
