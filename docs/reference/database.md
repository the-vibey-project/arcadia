# Database reference (D1)

Every table, the migration that made it, and what the site keeps in it.
`test/docs-reference.test.ts` fails when a migration or a table is missing here.

- **Databases:** `arcadia` (production), `arcadia-preview` (preview), a local SQLite copy for
  `npm run dev` (`npm run db:migrate:local -w @arcadia/web`). The names and ids are in
  `apps/web/wrangler.jsonc`: create each database with `npx wrangler d1 create <name>` and paste
  its id there.
- **Migrations** live in `migrations/`. `0001_baseline.sql` makes the whole schema in one go; every
  migration after it only ever adds. The deploy workflows apply them before the Worker deploys,
  so new code never meets an old schema. Writes to the preview and production
  databases are the operator's.
- **Better Auth's tables** come from `npm run db:auth-migration -w @arcadia/web` after
  `lib/auth-options.ts` changes; commit the new migration.
- **Free-plan limits:** reads and writes past the daily limits fail, so routes read lean and
  batch writes. The usage alarms email at 70% of each meter.

## Migrations

| Migration           | What it adds                                                                                                                                                                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0001_baseline.sql` | Better Auth's `user`, `session`, `account`, `verification` and `passkey`; `lesson_progress`, `check_attempt`, `learner`, `activity_day`, `card_state`; `assessment_attempt`, `certificate`; `billing_customer`, `entitlement`, `lifetime_purchase`, `stripe_event`; `contact_day`, `sign_in_link_day`, `daily_email_day`, `notice_log` |

## Accounts (Better Auth)

| Table          | Keeps                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `user`         | One row per learner: name, email, whether it is verified.                                              |
| `session`      | Signed-in sessions, with their expiry.                                                                 |
| `account`      | Each sign-in method linked to a learner (Google, GitHub, Microsoft, Apple). No passwords are ever set. |
| `verification` | Magic-link tokens until they are used or expire.                                                       |
| `passkey`      | Passkeys: public keys and counters, never a private key.                                               |

## Learning and habit

| Table             | Keeps                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `lesson_progress` | `(userId, lessonId)` → when it was finished. A guest's local record merges in at sign-in.                                                  |
| `check_attempt`   | `(userId, checkId)` → whether the first attempt was right. Check ids are `<lessonId>#<n>`.                                                 |
| `learner`         | Time zone (an unknown zone counts as UTC), the daily email switch and last send day, and `podcastVersion` for resetting feed links.        |
| `activity_day`    | `(userId, day)` → XP earned and reviews done on the learner's local day. Streaks and freezes are worked out from these rows, never stored. |
| `card_state`      | `(userId, cardId)` → each flashcard's FSRS state and due date. Card ids are `<lessonId>#` and 8 hex digits of SHA-256(front).              |

## Assessment and certificates

| Table                | Keeps                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assessment_attempt` | `(userId, assessmentId)` → best score, attempts, last attempt: `quiz:<id>` for a quiz, `boss:<week>` for a weekly challenge, `final:<book>` for a final. |
| `certificate`        | One per learner and book, frozen at issue: the printed name, course, hours, grade and date. `/verify/<id>` reads it.                                     |

## Payments

| Table               | Keeps                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `billing_customer`  | Each learner's Stripe customer id.                                                                                                                                |
| `entitlement`       | The learner's plan (`free`, `pro_monthly`, `pro_annual`, `lifetime`) and the last day paid for. Only the Stripe webhook writes it, after re-reading the customer. |
| `lifetime_purchase` | Lifetime plan payments and their refunds. Unrefunded rows count the seats sold against `billing.lifetime.seats`.                                                  |
| `stripe_event`      | Webhook event ids already handled, so a repeated event changes nothing.                                                                                           |

## Rations and notices

| Table              | Keeps                                                                                              |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `contact_day`      | Contact messages sent per UTC day (a share of the site's daily email budget).                      |
| `sign_in_link_day` | Sign-in links sent per day, for the site (a share of the email budget), each address and network.  |
| `daily_email_day`  | Daily emails reserved per UTC day (a share of the email budget), reserved before sending.          |
| `notice_log`       | Usage alarms sent, by kind (`usage:<meter>`, `usage:weekly`), so each goes once per meter per day. |
